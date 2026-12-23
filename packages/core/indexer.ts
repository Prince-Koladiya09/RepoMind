import { metadata } from "./git.ts";
import { Incremental } from "./analyze.ts";
let cache = new Incremental(),
  cachedRoot = "";
import { folder, archive } from "./input.ts";
import { analyze, hash, adapter } from "./analyze.ts";
import { chunksFor, embed } from "./engine.ts";
import { db, list, save, load } from "./store.ts";
import { settings } from "./config.ts";
import type { Input, Progress } from "./types.ts";
async function digest(model: string) {
  if (!model) return "";
  const response = await fetch("http://127.0.0.1:11434/api/tags", {
    signal: AbortSignal.timeout(10000),
  });
  const { models } = (await response.json()) as {
    models: { name: string; digest: string }[];
  };
  const tag = models.find(
    (m) => m.name === model || m.name === model + ":latest",
  );
  if (!tag?.digest)
    throw Error("Install the configured Ollama embedding model: " + model);
  return (
    tag.digest + ":" + (/nomic-embed-text/i.test(model) ? "prefixed" : "plain")
  );
}
export async function index(
  { root, data, name, repo, full }: Input,
  progress: Progress = console.log,
) {
  if (repo) {
    progress("Fetching default branch from GitHub");
    const token = process.env.GITHUB_TOKEN;
    const res = await fetch(
      token
        ? "https://api.github.com/repos/" + repo + "/zipball/HEAD"
        : "https://codeload.github.com/" + repo + "/zip/HEAD",
      {
        headers: token ? { Authorization: "Bearer " + token } : {},
        redirect: token ? "follow" : "error",
        signal: AbortSignal.timeout(60000),
      },
    );
    if (!res.ok)
      throw Error("Cannot download public repository. Try ZIP import.");
    if (!res.body) throw Error("Empty GitHub response");
    let total = 0;
    const parts = [];
    for await (const part of res.body) {
      total += part.length;
      if (total > 32 * 1024 ** 2) throw Error("GitHub archive exceeds 32 MiB");
      parts.push(part);
    }
    data = Buffer.concat(parts);
  }
  progress("Reading source");
  if (!root && !data) throw Error("Provide a folder or ZIP archive");
  const files = root ? await folder(root) : await archive(Buffer.from(data!));
  const git = root ? metadata(root) : undefined;
  const revision = hash(
    JSON.stringify([
      "v4",
      root,
      git,
      [...files, ...files.configs].map(([p, s]) => [p, hash(s)]).sort(),
      files.warnings,
    ]),
  );
  const model = settings.embed,
    modelDigest = await digest(model);
  const previous = list().find((x) => x.name === name);
  const old = previous && load(previous.id);
  if (
    !full &&
    previous?.revision === revision &&
    old?.modelDigest === modelDigest
  )
    return previous.id;
  progress("Resolving " + files.size + " files");
  if (full || root !== cachedRoot) {
    cache = new Incremental();
    cachedRoot = root ?? "";
  }
  const g = root ? cache.run(files) : analyze(files, adapter);
  if (root)
    progress("Parsed " + cache.parsed + " files, resolved " + cache.resolved);
  const accepted = new Set(g.nodes.map((n) => n.path));
  for (const p of files.keys()) if (!accepted.has(p)) files.delete(p);
  const chunks = chunksFor(g, files);
  if (!chunks.length) throw Error("Empty project");
  const vectorsByText = new Map<string, number[]>();
  const read = db.prepare(
    "SELECT vector FROM embeddings WHERE hash=? AND modelDigest=?",
  );
  const write = db.prepare("INSERT OR IGNORE INTO embeddings VALUES(?,?,?)");
  if (model)
    for (const c of chunks) {
      const hit = read.get(hash(c.text), modelDigest);
      if (hit) vectorsByText.set(c.text, JSON.parse(String(hit.vector)));
    }
  const vectors = model
    ? await embed(chunks, model, vectorsByText, progress, (s, v) =>
        write.run(hash(s), modelDigest, JSON.stringify(v)),
      )
    : [];
  progress("Saving snapshot");
  return save(
    name,
    revision,
    {
      ...g,
      files,
      chunks,
      vectors,
      model,
      modelDigest,
    },
    root,
    git,
  );
}
