import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { tmpdir } from "node:os";

const dir = mkdtempSync(resolve(tmpdir(), "repomind-unit-"));
vi.stubEnv("DATA_DIR", dir);
vi.stubEnv("CHAT_MODEL", "");
vi.stubEnv("EMBED_MODEL", "");
vi.stubEnv("PORT", "4317");
const original = new DatabaseSync(resolve(dir, "local.db"));
original.exec(
  "CREATE TABLE scans(id INTEGER PRIMARY KEY,data BLOB); INSERT INTO scans VALUES(1,x'01')",
);
original.close();
const { index } = await import("../packages/core/indexer.ts");
const { legacy, load, list, remove, db } =
  await import("../packages/core/store.ts");
const { walk, ask } = await import("../packages/core/engine.ts");
const { compare } = await import("../packages/core/compare.ts");
const { config } = await import("../packages/core/config.ts");
const { enqueue, state, cancel, recover, closeIdleWorker } =
  await import("../packages/server/jobs.ts");
const input = { root: resolve("test/fixtures/seatworks"), name: "Seatworks" };
let id: number;
beforeAll(async () => {
  id = await index(input, () => {});
});
afterAll(async () => {
  await closeIdleWorker();
  db.close();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});
describe("local snapshots", () => {
  it("keeps compiler aliases available to navigation after a database reload", async () => {
    const { save } = await import("../packages/core/store.ts");
    const { navigate } = await import("../packages/core/navigation.ts");
    const g = load(id);
    g.files.configs = new Map([
      [
        "tsconfig.json",
        '{"compilerOptions":{"baseUrl":".","paths":{"@/*":["*"]}}}',
      ],
    ]);
    g.files.set(
      "checkout.ts",
      g.files.get("checkout.ts")!.replace("./pricing", "@/pricing"),
    );
    const copy = save("aliases", "alias-test", g);
    try {
      const restored = load(copy);
      const n = restored.nodes.find((n) => n.name === "checkout")!;
      const col =
        restored.files.get("checkout.ts")!.split("\n")[3].indexOf("totalCost") +
        1;
      expect(navigate(restored, n.id, 4, col).definitions[0].path).toBe(
        "pricing.ts",
      );
    } finally {
      remove(copy);
    }
  });
  it("explains how to upgrade without removing legacy rows", () => {
    expect(legacy).toContain("Re-index");
    expect(db.prepare("SELECT id FROM scans").get()?.id).toBe(1);
    expect(() => config({ PORT: "70000" })).toThrow("PORT");
  });
  it("reuses unchanged content and exposes source", async () => {
    expect(await index(input, () => {})).toBe(id);
    expect(list()).toHaveLength(1);
    expect(load(id).files.get("pricing.ts")).toContain("price * 0.05");
  });
  it("retains the six affected callers, direction and evidence lines", () => {
    const g = load(id);
    const symbol = (name: string) => g.nodes.find((n) => n.name === name)!.id;
    expect(g.warnings).toEqual([]);
    const fee = symbol("bookingFee");
    expect(
      walk(g, fee, "in", 4)
        .map((p) => g.nodes[p.id].name)
        .sort(),
    ).toEqual([
      "checkout",
      "createOrder",
      "preview",
      "quote",
      "receipt",
      "totalCost",
    ]);
    expect(
      walk(g, symbol("receipt"), "out", 4, fee)?.map((e) => g.nodes[e.to].name),
    ).toEqual(["createOrder", "checkout", "totalCost", "bookingFee"]);
    expect(walk(g, fee, "in", 1)[0].via[0].line).toBe(6);
    expect(walk(g, fee, "out", 4, symbol("receipt"))).toBeNull();
  });
  it("ranks exact symbols and adds graph evidence without Ollama", async () => {
    const g = load(id);
    const result = await ask(g, "Where is bookingFee calculated?");
    expect(g.nodes[result.results[0].id].name).toBe("bookingFee");
    expect(
      result.results.some((c) => c.reason.includes("calls bookingFee")),
    ).toBe(true);
    expect((await ask(g, "zzzzzz")).results).toEqual([]);
  });
  it("compares additions, modifications and removals", () => {
    const g = load(id);
    const changed = load(id);
    changed.nodes[1].digest = "changed";
    changed.nodes[2].name = "newName";
    expect(
      compare(changed, g)
        .map((c) => c.state)
        .sort(),
    ).toEqual(["Added", "Modified", "Removed"]);
  });
  it("cancels a worker and recovers an interrupted job from SQLite", async () => {
    enqueue({ ...input, name: "cancel-me" });
    expect((await cancel()).error).toMatch(/cancelled/);
    db.prepare(
      "INSERT INTO jobs(state,name,root) VALUES('running','recovered',?)",
    ).run(input.root);
    recover();
    await vi.waitFor(() => expect(state().id, state().error).toBeTruthy(), {
      timeout: 15000,
    });
    expect(list()[0].name).toBe("recovered");
  }, 20000);
  it("deletes only the selected snapshot and its search index", () => {
    // Force a multi-page FTS deletion even when the fixture is small.
    db.prepare(
      "WITH RECURSIVE seq(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM seq WHERE i<1000) INSERT INTO keywords SELECT printf('%0500d',i),?,i FROM seq",
    ).run(id);
    const survivor = list().find((scan) => scan.id !== id)!;
    remove(id);
    expect(() => load(id)).toThrow("missing");
    expect(
      db.prepare("SELECT count(*) n FROM keywords WHERE snapshot=?").get(id)?.n,
    ).toBe(0);
    expect(list()).toHaveLength(1);
    expect(load(survivor.id).keyword(["booking"])).not.toHaveLength(0);
    // A writable system temp directory is not guaranteed on Windows.
    expect(db.prepare("PRAGMA temp_store").get()?.temp_store).toBe(2);
  });
});
