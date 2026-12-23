import { DirectedGraph } from "graphology";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const louvain: typeof import("graphology-communities-louvain").default = require("graphology-communities-louvain");
const pagerank: typeof import("graphology-metrics/centrality/pagerank.js").default = require("graphology-metrics/centrality/pagerank.js");
import { stronglyConnectedComponents } from "graphology-components";
import type { Graph, Files } from "./types.ts";
export function insights(g: Graph & { files: Files }) {
  const modules = new DirectedGraph(),
    symbols = new DirectedGraph();
  const inbound = new Set<number>();
  const code = new Map(
    [...g.files].map(([path, text]) => [path, text.split("\n")]),
  );
  for (const path of g.files.keys()) modules.addNode(path);
  for (const n of g.nodes) symbols.addNode(n.id);
  for (const e of g.edges) {
    if (e.type === "contains") continue;
    const a = g.nodes[e.from],
      b = g.nodes[e.to];
    inbound.add(e.to);
    if (a.path !== b.path) modules.mergeEdge(a.path, b.path);
    if (["calls", "constructs", "renders", "references"].includes(e.type))
      symbols.mergeEdge(e.from, e.to);
  }
  const membership = louvain(modules, { randomWalk: false });
  const clusters = Object.values(
    [...g.files.keys()].reduce<Record<number, string[]>>((a, p) => {
      (a[membership[p]] ??= []).push(p);
      return a;
    }, {}),
  );
  const cycles = stronglyConnectedComponents(modules).filter(
    (c) => c.length > 1,
  );
  const scores = pagerank(symbols, { getEdgeWeight: null, maxIterations: 250 });
  const central = g.nodes
    .filter((n) => n.kind !== "file")
    .map((n) => ({ id: n.id, score: scores[n.id] }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 25);
  const entries = g.nodes
    .filter(
      (n) =>
        n.kind === "route" ||
        (n.kind === "file" &&
          (/(^|\/)(cli|main|server|bin)\.[jt]s$|(^|\/)bin\//.test(n.path) ||
            code.get(n.path)?.[0].startsWith("#!"))),
    )
    .map((n) => n.id);
  const possibleDead = g.nodes
    .filter(
      (n) =>
        ["method", "class", "function"].includes(n.kind) &&
        !entries.includes(n.id) &&
        !inbound.has(n.id) &&
        !/\bexport\b|exports\./.test(code.get(n.path)?.[n.start - 1] ?? ""),
    )
    .map((n) => n.id);
  const flows: number[][] = [];
  for (const entry of entries) {
    const seen = new Set([entry]),
      queue = [[entry]];
    for (const path of queue) {
      const next = symbols
        .outNeighbors(path.at(-1)!)
        .map(Number)
        .filter((id) => !seen.has(id));
      if (!next.length || path.length >= 10) {
        if (path.length > 1) flows.push(path);
      } else
        for (const id of next.slice(0, 10)) {
          seen.add(id);
          queue.push([...path, id]);
        }
      if (flows.length >= 200 || queue.length > 1000) break;
    }
    if (flows.length >= 200) break;
  }
  const cite = (id: number) => {
    const n = g.nodes[id];
    return n.qualifiedName + " (" + n.path + ":" + n.start + ")";
  };
  const diagram = ["flowchart LR"];
  const label = (id: number) =>
    "n" + id + '["' + cite(id).replace(/[^\w. /():-]/g, "_") + '"]';
  for (const f of flows.slice(0, 15))
    diagram.push("  " + f.map(label).join(" --> "));
  if (diagram.length === 1)
    for (const { id } of central.slice(0, 10)) diagram.push("  " + label(id));
  const section = (title: string, rows: string[]) => [
    "",
    "## " + title,
    "",
    ...(rows.length ? rows.map((r) => "- " + r) : ["None identified."]),
  ];
  const fence = String.fromCharCode(96).repeat(3);
  const markdown = [
    "# Repository architecture",
    "",
    g.files.size +
      " files, " +
      clusters.length +
      " Louvain communities. Flows approximate static reachability.",
    "",
    fence + "mermaid",
    ...diagram,
    fence,
    ...section(
      "Module communities",
      clusters.map((c) => c.join(", ")),
    ),
    ...section(
      "Central symbols",
      central.map((c) => cite(c.id) + " " + c.score.toFixed(5)),
    ),
    ...section(
      "Circular dependency groups",
      cycles.map((c) => c.join(", ")),
    ),
    ...section("Entry points", entries.map(cite)),
    ...section(
      "Execution flows",
      flows.map((p) => p.map(cite).join(" → ")),
    ),
    ...section("Possible dead code", possibleDead.map(cite)),
  ].join("\n");
  return { clusters, cycles, central, entries, possibleDead, flows, markdown };
}
