import { folder, archive } from "./input.js";
import { analyze, hash } from "./analyze.js";
import { chunksFor, embed } from "./engine.js";
import { list, save, load } from "./store.js";
import { parentPort, workerData } from "node:worker_threads";
export async function index(
  { root, data, name, repo },
  progress = console.log,
) {
  if (repo) {
    progress("Fetching default branch from GitHub");
    const res = await fetch(
      "https://codeload.github.com/" + repo + "/zip/HEAD",
      { redirect: "error", signal: AbortSignal.timeout(60000) },
    );
    if (!res.ok)
      throw Error("Cannot download public repository. Try ZIP import.");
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
  const files = root ? await folder(root) : await archive(Buffer.from(data));
  const revision = hash(
    JSON.stringify([...files].map(([p, s]) => [p, hash(s)]).sort()),
  );
  const model = process.env.EMBED_MODEL || "";
  const previous = list().find((x) => x.name === name);
  const old = previous && load(previous.id);
  if (previous?.revision === revision && old.model === model)
    return previous.id;
  progress("Resolving " + files.size + " files");
  const g = analyze(files);
  const chunks = chunksFor(g, files);
  if (!chunks.length) throw Error("Empty project");
  const cache = new Map();
  if (model && old?.model === model)
    old.chunks.forEach((c, i) => cache.set(c.text, old.vectors[i]));
  const vectors = model ? await embed(chunks, model, cache, progress) : [];
  progress("Saving snapshot");
  return save(name, revision, { ...g, files, chunks, vectors, model });
}
if (parentPort)
  index(workerData, (status) => parentPort.postMessage({ status }))
    .then((id) => parentPort.postMessage({ id }))
    .catch((e) => parentPort.postMessage({ error: e.message }));
