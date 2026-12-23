import http from "node:http";
import { readFile } from "node:fs/promises";
import { Worker } from "node:worker_threads";
import { list, load, remove } from "./store.js";
import { walk, ask, adjacency } from "./engine.js";
const port = Number(process.env.PORT || 4317);
const hosts = ["localhost:" + port, "127.0.0.1:" + port];
let job = {},
  active,
  graph;
function run(workerData) {
  if (job.status) throw Error("Indexing in progress");
  const worker = new Worker(new URL("./indexer.js", import.meta.url), {
    workerData,
    resourceLimits: { maxOldGenerationSizeMb: 1536 },
  });
  job = { status: "Starting" };
  worker
    .on("message", (m) => (job = m))
    .on("error", (e) => (job = { error: e.message }))
    .on("exit", () => {
      if (job.status) job = { error: "Worker stopped" };
    });
}
async function body(req) {
  let n = 0,
    parts = [];
  for await (const b of req) {
    n += b.length;
    if (n > 32 * 1024 ** 2) throw Error("Upload exceeds 32 MiB");
    parts.push(b);
  }
  return Buffer.concat(parts);
}
export function compare(g, old) {
  function map(x) {
    return new Map(
      x.nodes.map((n) => [
        JSON.stringify([n.path, x.nodes[n.parent]?.name, n.name, n.kind]),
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
const assets = {
  "/": "index.html",
  "/app.js": "app.js",
  "/style.css": "style.css",
};
http
  .createServer(async (req, res) => {
    function send(x) {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(x));
    }
    try {
      if (
        !hosts.includes(req.headers.host) ||
        (req.headers.origin &&
          !hosts.includes(req.headers.origin.replace(/^http:\/\//, "")))
      )
        throw Error("Local access only");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
      );
      res.setHeader("Cache-Control", "no-store");
      const { pathname: p, searchParams: s } = new URL(
        req.url,
        "http://localhost",
      );
      if (Object.hasOwn(assets, p)) {
        res.setHeader(
          "Content-Type",
          p === "/"
            ? "text/html; charset=utf-8"
            : p.endsWith("js")
              ? "text/javascript"
              : "text/css",
        );
        return res.end(
          await readFile(new URL("../public/" + assets[p], import.meta.url)),
        );
      }
      if (req.headers["x-repomind"] !== "1")
        throw Error("Missing client header");
      if (p === "/state")
        return send({ job, scans: list(), chat: process.env.CHAT_MODEL || "" });
      const id = Number(s.get("id"));
      if (req.method === "POST") {
        if (p === "/delete") {
          remove(id);
          active = null;
          graph = null;
          return send({ ok: true });
        }
        if (p === "/demo") {
          run({ root: "demo", name: "Seatworks" });
          return send(job);
        }
        if (p === "/github") {
          const repo = s.get("repo") || "";
          if (
            !/^[a-z0-9-]{1,39}\/[a-z0-9_.-]{1,100}$/i.test(repo) ||
            repo.endsWith("/.") ||
            repo.endsWith("/..")
          )
            throw Error("Enter owner/repository");
          run({ repo, name: repo });
          return send(job);
        }
        if (p === "/upload") {
          run({
            data: await body(req),
            name: (s.get("name") || "Project").slice(0, 100),
          });
          return send(job);
        }
      }
      if (!graph || id !== active) {
        graph = load(id);
        active = id;
        graph.links = adjacency(graph);
      }
      const g = graph;
      const node = Number(s.get("node"));
      if (p === "/overview") {
        const { nodes, warnings, calls, unresolved, model } = g;
        return send({
          nodes,
          warnings,
          calls,
          unresolved,
          model,
          edges: g.edges.length,
          files: g.files.size,
        });
      }
      if (p === "/graph") return send({ nodes: g.nodes, edges: g.edges });
      if (p === "/compare") return send(compare(g, load(+s.get("base"))));
      if (p === "/ask")
        return send(await ask(g, (s.get("q") || "").slice(0, 1000)));
      if (!g.nodes[node]) throw Error("Unknown symbol");
      if (p === "/source")
        return send({ text: g.files.get(g.nodes[node].path) });
      if (p === "/impact")
        return send(
          walk(g, node, s.get("dir"), Math.min(6, Number(s.get("depth")) || 2)),
        );
      if (p === "/trace")
        return send({ path: walk(g, node, "out", 12, +s.get("target")) });
      throw Error("Unknown action");
    } catch (e) {
      res.statusCode = 400;
      send({ error: e.message });
    }
  })
  .listen(port, "127.0.0.1", () =>
    console.log("RepoMind ready at http://127.0.0.1:" + port),
  );
