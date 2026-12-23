import { it, expect } from "vitest";
import { assess, rename } from "../packages/core/changes.ts";
import { analyze, adapter } from "../packages/core/analyze.ts";
import { folder } from "../packages/core/input.ts";
const files = await folder("test/fixtures/seatworks");
const graph = { ...analyze(files, adapter), files };
it("reports downstream API changes with a transparent score", () => {
  const r = assess(
    graph,
    "diff --git a/pricing.ts b/pricing.ts\n--- a/pricing.ts\n+++ b/pricing.ts\n@@ -3 +3 @@\n-old\n+new",
  );
  expect(r.callers).toHaveLength(6);
  expect(r.exports.join()).toContain("receipt");
  expect(r.markdown).toMatch(/heuristic/i);
});
it("previews references without writing to the source", () => {
  const id = graph.nodes.find((n) => n.name === "totalCost")!.id;
  const result = rename(graph, id, "orderTotal");
  expect(result.references.some((r) => r.path === "checkout.ts")).toBe(true);
  expect(result.patch).toContain("+export function orderTotal");
  expect(files.get("pricing.ts")).not.toContain("orderTotal");
});
