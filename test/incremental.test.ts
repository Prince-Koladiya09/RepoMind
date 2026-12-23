import { expect, it } from "vitest";
import { analyze, adapter, Incremental } from "../packages/core/analyze.ts";
it("invalidates dependencies but retains independent modules", () => {
  const files = new Map([
    ["a.ts", "export function a(){}"],
    ["b.ts", "import {a} from './a';export function b(){a()}"],
    ["c.ts", "export function c(){}"],
  ]);
  const cache = new Incremental();
  cache.run(files);
  files.set("a.ts", "export function renamed(){}");
  expect(cache.run(files)).toEqual(analyze(files, adapter));
  expect(cache.parsed).toBe(1);
  expect(cache.resolved).toBe(2);
  files.delete("b.ts");
  expect(cache.run(files)).toEqual(analyze(files, adapter));
});
it("benchmarks one change across 1000 modules", () => {
  const files = new Map(
    Array.from(
      { length: 1000 },
      (_, i) =>
        [
          i + ".ts",
          "export function x(){return 1}; export function y(){return x()}",
        ] as const,
    ),
  );
  const cache = new Incremental();
  cache.run(files);
  files.set("0.ts", "export function z(){}");
  const start = performance.now(),
    warm = cache.run(files),
    mid = performance.now(),
    cold = analyze(files, adapter),
    end = performance.now();
  console.log("1000 files, incremental/full ms", mid - start, end - mid);
  expect(warm).toEqual(cold);
  expect(cache.parsed).toBe(1);
  expect(cache.resolved).toBe(1);
}, 20000);
