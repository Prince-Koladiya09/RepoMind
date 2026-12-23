import { it, expect } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { cases } from "./fixtures/analysis/cases.ts";
import { analyze, adapter } from "../packages/core/analyze.ts";
import { archive } from "../packages/core/input.ts";
import { compare } from "../packages/core/compare.ts";
const graph = (data: Record<string, string>) =>
  analyze(new Map(Object.entries(data)), adapter);
function zipped(root: string, files: Record<string, string>) {
  return archive(
    Buffer.from(
      zipSync(
        Object.fromEntries(
          Object.entries(files).map(([p, s]) => [root + "/" + p, strToU8(s)]),
        ),
      ),
    ),
  );
}
for (const [type, code, from, to, confidence = "exact"] of cases)
  it(type + " " + from + " -> " + to, () => {
    const { nodes, edges } = graph({ "view.tsx": code });
    expect(
      edges.some(
        (e) =>
          nodes[e.from].name === from &&
          nodes[e.to].name === to &&
          e.from !== e.to &&
          e.type === type &&
          e.confidence === confidence &&
          e.line === 1,
      ),
    ).toBe(true);
  });
it("resolves inherited aliases, nested jsconfig and workspaces", () => {
  const { edges } = graph({
    "base.json":
      '{"compilerOptions":{"baseUrl":".","paths":{"@/*":["src/*"]}}}',
    "tsconfig.json": '{"extends":"./base.json"}',
    "src/a.ts": "export function a(){}",
    "main.ts": "import {a} from '@/a';a()",
    "lib/package.json": '{"name":"@scope/pkg","main":"index.js"}',
    "lib/index.js": "export function b(){}",
    "sub/jsconfig.json":
      '{"compilerOptions":{"baseUrl":".","paths":{"alias":["../src/a"]}}}',
    "sub/view.js":
      "import {a} from 'alias';import {b} from '@scope/pkg';a();b();",
    "index.ts": "export {a} from './src/a'",
  });
  expect(edges.filter((e) => e.type === "calls")).toHaveLength(3);
  expect(edges.some((e) => e.type === "re-exports")).toBe(true);
});
it("connects a fetch to a Next handler", () => {
  const g = graph({
    "src/app/api/items/route.ts": "export function GET(){}",
    "ui.js": "function view(){fetch('/api/items?q=1')}",
  });
  expect(
    g.edges.some(
      (e) =>
        g.nodes[e.from].name === "view" &&
        g.nodes[e.to].kind === "route" &&
        e.confidence === "inferred",
    ),
  ).toBe(true);
});
it("keeps IDs stable across edits, distinguishing object owners", () => {
  const ids = (extra: string) =>
    graph({ "a.ts": extra + "const x={get:()=>1},y={get:()=>2}" })
      .nodes.filter((n) => n.name === "get")
      .map((n) => n.stableId);
  expect(new Set(ids("")).size).toBe(2);
  expect(ids("function unrelated(){}")).toEqual(ids(""));
});
it("normalizes archive roots before comparison", async () => {
  const files = { "src/test.ts": "export function example(){}" };
  expect(
    compare(
      analyze(await zipped("old", files), adapter),
      analyze(await zipped("new", files), adapter),
    ),
  ).toEqual([]);
});
it("skips oversized sources and reports reasons", async () => {
  const files = await zipped("root", {
    "a.ts": "x".repeat(524289),
    "good.js": "function ok(){}",
  });
  expect([...files.keys()]).toEqual(["good.js"]);
  expect(files.warnings.join()).toMatch(/a.ts.*512/);
});
it("applies ignore files and rejects invalid source", async () => {
  const files = await zipped("repo", {
    ".gitignore": "ignored.js",
    ".repomindignore": "private.js",
    "sub/.gitignore": "*.ts\n!good.ts",
    "ignored.js": "1",
    "sub/private.js": "2",
    "sub/bad.ts": "1",
    "sub/good.ts": "export const x=1",
    "broken.js": "function {",
    "binary.ts": "\0",
    "auto.generated.js": "0",
  });
  const g = analyze(files, adapter);
  expect(g.nodes.filter((n) => n.kind === "file").map((n) => n.path)).toEqual([
    "sub/good.ts",
  ]);
  expect(g.warnings.join()).toMatch(/broken.js/);
});
