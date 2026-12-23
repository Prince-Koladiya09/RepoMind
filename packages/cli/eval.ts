import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { search, tokens, type Mode } from "../core/engine.ts";
const dir = ".repomind/eval";
mkdirSync(dir, { recursive: true });
process.env.DATA_DIR = dir;
process.env.EMBED_MODEL = "";
const { index } = await import("../core/indexer.ts");
const { load } = await import("../core/store.ts");
const cases: { repo: string; path: string; name: string; q: string }[] =
  JSON.parse(readFileSync("test/fixtures/questions.json", "utf8"));
const pins = [
  ["sindresorhus/p-limit", "a8a6fbec4e0e866d6d779b10889bb4f5567e70eb"],
  ["expressjs/express", "43fca52d28a422c8be48fd489cbd4f2d6152bab6"],
  ["colinhacks/zod", "a68a1aee7b3b4c189bac19680dd6f0a1ac9e9e9f"],
];
function vector(s: string) {
  const v = new Map<string, number>();
  for (const t of tokens(s)) v.set(t, 1 + Math.log(1 + (v.get(t) ?? 0)));
  const norm = Math.hypot(...v.values());
  for (const [k, x] of v) v.set(k, x / norm);
  return v;
}
const modes: Mode[] = ["bm25", "vector", "hybrid", "graph"];
const results = modes.map(() => ({ five: 0, ten: 0, mrr: 0, ms: 0 }));
const failures: string[] = [];
for (const [repo, sha] of pins) {
  const name = repo.split("/")[1],
    file = dir + "/" + sha + ".zip";
  if (!existsSync(file)) {
    const r = await fetch(
      "https://codeload.github.com/" + repo + "/zip/" + sha,
    );
    if (!r.ok) throw Error("Archive unavailable: " + repo);
    writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  }
  const g = load(await index({ name, data: readFileSync(file) }, () => {}));
  const docs = g.chunks.map((c) => vector(c.text));
  for (const c of cases.filter((x) => x.repo === name)) {
    for (const [i, m] of modes.entries()) {
      const stats = results[i],
        start = performance.now();
      const { results: found } = await search(
        g,
        c.q,
        m,
        () => {
          const q = [...vector(c.q)];
          return docs
            .map((d, j) => ({
              j,
              s: q.reduce((n, [k, v]) => n + v * (d.get(k) ?? 0), 0),
            }))
            .filter((x) => x.s > 0)
            .sort((a, b) => b.s - a.s)
            .map((x) => x.j);
        },
        20000,
      );
      stats.ms += performance.now() - start;
      const rank =
        1 +
        found
          .slice(0, 10)
          .findIndex(
            (x) =>
              g.nodes[x.id].path === c.path && g.nodes[x.id].name === c.name,
          );
      if (rank) {
        stats.ten++;
        stats.mrr += 1 / rank;
        if (rank <= 5) stats.five++;
      } else
        failures.push(
          "- " +
            m +
            " / " +
            name +
            " / " +
            c.q +
            " (" +
            c.path +
            " · " +
            c.name +
            ")",
        );
    }
  }
}
const rows = results.map(
  (r, i) =>
    "| " +
    modes[i] +
    " | " +
    [r.five, r.ten, r.mrr, r.ms]
      .map((x) => (x / cases.length).toFixed(3))
      .join(" | ") +
    " |",
);
const report = [
  "# Search evaluation",
  "",
  cases.length +
    " questions across three pinned repositories. A hit requires the expected path and symbol. MRR is truncated at 10. Mean query time excludes indexing. Vector uses normalized sparse token frequencies with cosine similarity, an offline baseline. Ollama was unavailable. Hybrid uses RRF, graph adds neighbors. No reranker enabled.",
  "",
  "| Mode | Recall@5 | Recall@10 | MRR@10 | Mean ms |",
  "| --- | --- | --- | --- | --- |",
  ...rows,
  "",
  "## Misses at 10",
  "",
  ...failures,
  "",
].join("\n");
writeFileSync("docs/EVALUATION.md", report);
console.log(rows.join("\n"));
