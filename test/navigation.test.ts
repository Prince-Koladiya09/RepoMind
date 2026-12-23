import { expect, it } from "vitest";
import { navigate } from "../packages/core/navigation.ts";
import { folder } from "../packages/core/input.ts";
import { adapter, analyze } from "../packages/core/analyze.ts";
it("finds a cross-file definition and references using editor coordinates", async () => {
  const files = await folder("test/fixtures/seatworks");
  const g = { ...analyze(files, adapter), files };
  const id = g.nodes.find((n) => n.name === "checkout")!.id;
  const line = files.get("checkout.ts")!.split("\n")[3];
  const result = navigate(g, id, 4, line.indexOf("totalCost") + 1);
  expect(result.definitions).toContainEqual(
    expect.objectContaining({ path: "pricing.ts", line: 5 }),
  );
  expect(result.references).toContainEqual(
    expect.objectContaining({ path: "checkout.ts", line: 7 }),
  );
  expect(() => navigate(g, id, 990, 1)).toThrow();
});
