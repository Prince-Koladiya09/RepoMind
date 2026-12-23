import { folder, archive } from "./input.ts";
import { analyze, hash, adapter } from "./analyze.ts";
import { chunksFor, embed } from "./engine.ts";
import { list, save, load } from "./store.ts";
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
  return tag.digest;
}
export async function index(
  { root, data, name, repo }: Input,
  progress: Progress = console.log,
) {
  if (repo) {
    progress("Fetching default branch from GitHub");
    const res = await fetch(
      "https://codeload.github.com/" + repo + "/zip/HEAD",
      { redirect: "error", signal: AbortSignal.timeout(60000) },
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
  const revision = hash(
    JSON.stringify([
      "v2",
      [...files, ...files.configs].map(([p, s]) => [p, hash(s)]).sort(),
      files.warnings,
    ]),
  );
  const model = settings.embed,
    modelDigest = await digest(model);
  const previous = list().find((x) => x.name === name);
  const old = previous && load(previous.id);
  if (previous?.revision === revision && old?.modelDigest === modelDigest)
    return previous.id;
  progress("Resolving " + files.size + " files");
  const g = analyze(files, adapter);
  const accepted = new Set(g.nodes.map((n) => n.path));
  for (const p of files.keys()) if (!accepted.has(p)) files.delete(p);
  const chunks = chunksFor(g, files);
  if (!chunks.length) throw Error("Empty project");
  const cache = new Map<string, number[]>();
  if (model && old?.modelDigest === modelDigest)
    old.chunks.forEach((c, i) => cache.set(c.text, old.vectors[i]));
  const vectors = model ? await embed(chunks, model, cache, progress) : [];
  progress("Saving snapshot");
  return save(name, revision, {
    ...g,
    files,
    chunks,
    vectors,
    model,
    modelDigest,
  });
}
