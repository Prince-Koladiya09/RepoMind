import { it, expect, vi } from "vitest";
import { chunksFor, embed } from "../packages/core/engine.ts";
import { adapter, analyze } from "../packages/core/analyze.ts";
it("keeps a function body out of its enclosing file chunk", () => {
  const files = new Map([
    ["a.ts", 'import "x"\nfunction read(){return "needle"}'],
  ]);
  const chunks = chunksFor(analyze(files, adapter), files);
  expect(chunks.filter((c) => c.text.includes("needle"))).toHaveLength(1);
});
it("prefixes nomic documents", async () => {
  const fetcher = vi.fn(async () => Response.json({ embeddings: [[1]] }));
  vi.stubGlobal("fetch", fetcher);
  try {
    await embed(
      [{ text: "abc", id: 0, start: 1, end: 1 }],
      "nomic-embed-text",
      new Map(),
      () => {},
    );
    expect(JSON.parse(fetcher.mock.calls[0][1].body).input).toEqual([
      "search_document: abc",
    ]);
  } finally {
    vi.unstubAllGlobals();
  }
});
