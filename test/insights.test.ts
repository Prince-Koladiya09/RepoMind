import { it, expect } from "vitest";
import { analyze, adapter } from "../packages/core/analyze.ts";
import { insights } from "../packages/core/insights.ts";
it("finds circular modules and bounded CLI flows with citations", () => {
  const files = new Map([
    ["cli.ts", "import {go} from './lib'; export function cli(){}; go();"],
    [
      "lib.ts",
      "import {cli} from './cli'; export function go(){cli()}\nfunction unused(){}",
    ],
  ]);
  const g = { ...analyze(files, adapter), files };
  const r = insights(g);
  expect(r.cycles[0].sort()).toEqual(["cli.ts", "lib.ts"]);
  expect(r.flows[0].map((id) => g.nodes[id].name)).toEqual([
    "cli.ts",
    "go",
    "cli",
  ]);
  expect(r.possibleDead.map((id) => g.nodes[id].name)).toEqual(["unused"]);
  expect(r.markdown).toContain("lib.ts:1");
  expect(r.central[0].score).toBeGreaterThan(0);
});
