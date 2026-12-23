import type { Graph } from "./types.ts";
export function compare(g: Graph, old: Graph) {
  function map(x: Graph) {
    return new Map(
      x.nodes.map((n) => [
        JSON.stringify([
          n.stableId,
          n.path,
          x.nodes[n.parent ?? -1]?.name,
          n.name,
          n.kind,
        ]),
        n,
      ]),
    );
  }
  const a = map(g),
    b = map(old),
    changes = [];
  for (const [key, n] of a) {
    const before = b.get(key);
    if (before?.digest === n.digest) continue;
    changes.push({
      id: n.id,
      name: n.name,
      path: n.path,
      state: before ? "Modified" : "Added",
    });
  }
  for (const [key, n] of b)
    if (!a.has(key))
      changes.push({ name: n.name, path: n.path, state: "Removed" });
  return changes;
}
