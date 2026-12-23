import { insights } from "../core/insights.ts";
import { navigate } from "../core/navigation.ts";
import { changes, rename } from "../core/changes.ts";
import { Readable } from "node:stream";
import { respond } from "../core/chat.ts";
import { db, conversation } from "../core/store.ts";
import { history, diff, observe } from "../core/git.ts";
const watchers = new Map<string, () => void>();
import Fastify, { LogController } from "fastify";
import assets from "@fastify/static";
import { basename, resolve } from "node:path";
import { settings } from "../core/config.ts";
import { legacy, list, load, remove } from "../core/store.ts";
import { compare } from "../core/compare.ts";
import { ask, walk, adjacency } from "../core/engine.ts";
import { recover, state, enqueue, cancel } from "./jobs.ts";
const { port } = settings;
const hosts = ["127.0.0.1:" + port, "localhost:" + port];
const app = Fastify({
  logger: true,
  logController: new LogController({ disableRequestLogging: true }),
  bodyLimit: 32 * 1024 ** 2,
});
if (legacy) app.log.warn(legacy);
app.addHook("onRequest", async (req, reply) => {
  reply
    .header("Cache-Control", "no-store")
    .header(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
    );
  if (
    !hosts.includes(req.headers.host || "") ||
    (req.headers.origin &&
      !hosts.some((h) => req.headers.origin === "http://" + h))
  )
    return reply.code(403).send({ error: "Local access only" });
});
app.setErrorHandler((err, req, reply) => {
  const error = err instanceof Error ? err.message : "Request failed";
  req.log.warn({ route: req.routeOptions.url, error }, "Request failed");
  reply.code(400).send({ error });
});
await app.register(assets, { root: resolve("packages/web/dist") });
app.addContentTypeParser(
  [
    "application/zip",
    "application/x-zip-compressed",
    "application/octet-stream",
  ],
  { parseAs: "buffer" },
  (_req, data, done) => done(null, data),
);
const integer = { type: "integer", minimum: 0 };
const id = { ...integer, minimum: 1 };
const string = { type: "string", minLength: 1, maxLength: 1000 };
const routes = {
  state: {},
  folder: { root: string },
  github: {
    repo: { ...string, pattern: "^[a-zA-Z0-9-]{1,39}/[a-zA-Z0-9_.-]{1,100}$" },
  },
  upload: { name: string },
  cancel: {},
  delete: { id },
  history: { id },
  changes: { id, base: string, head: string },
  rename: { id, node: integer, name: string },
  gitdiff: { id, base: string, head: string },
  watch: { id, enabled: { type: "boolean" } },
  reindex: { id, full: { type: "boolean" } },
  overview: { id },
  insights: { id },
  graph: { id },
  compare: { id, base: id },
  ask: { id, q: string },
  chat: { id, q: string },
  conversation: { id },
  source: { id, node: integer },
  navigate: { id, node: integer, line: id, column: id },
  impact: {
    id,
    node: integer,
    dir: { enum: ["in", "out"] },
    depth: { ...id, maximum: 6 },
  },
  trace: { id, node: integer, target: integer },
};
interface Query {
  line: number;
  column: number;
  head: string;
  full: boolean;
  enabled: boolean;
  id: number;
  root: string;
  name: string;
  repo: string;
  node: number;
  base: number;
  q: string;
  dir: string;
  depth: number;
  target: number;
}
let cached: ReturnType<typeof load> | undefined, active: number;
for (const [key, properties] of Object.entries(routes)) {
  app.route<{ Querystring: Query }>({
    method: [
      "chat",
      "watch",
      "reindex",
      "folder",
      "github",
      "upload",
      "delete",
      "cancel",
    ].includes(key)
      ? "POST"
      : "GET",
    url: "/" + key,
    schema: {
      headers: {
        type: "object",
        required: ["x-repomind"],
        properties: { "x-repomind": { const: "1" } },
      },
      querystring: {
        type: "object",
        properties,
        required: Object.keys(properties).filter(
          (k) => !["depth", "dir", "name"].includes(k),
        ),
      },
    },
    async handler(req, reply) {
      const { id, root, repo, name, node, base, q, dir, depth, target } =
        req.query;
      switch (key) {
        case "state":
          return {
            job: state(),
            scans: list(),
            chat: settings.chat,
            legacy,
            watching: [...watchers.keys()],
          };
        case "cancel":
          return cancel();
        case "folder":
          return enqueue({
            root: resolve(root),
            name: basename(resolve(root)) || root,
          });
        case "github":
          if (/\/\.{1,2}$/.test(repo)) throw Error("Enter owner/repository");
          return enqueue({ repo, name: repo });
        case "upload":
          if (!Buffer.isBuffer(req.body)) throw Error("Upload a ZIP file");
          return enqueue({ name: name || "Project", data: req.body });
        case "delete": {
          const path = list().find((s) => s.id === id)?.root;
          remove(id);
          if (path && !list().some((s) => s.root === path)) {
            watchers.get(path)?.();
            watchers.delete(path);
          }
          cached = undefined;
          return { ok: true };
        }
      }
      if (["changes", "history", "gitdiff", "watch", "reindex"].includes(key)) {
        const scan = list().find((s) => s.id === id);
        if (!scan?.root) throw Error("Import a local checkout first");
        const { root, name } = scan;
        if (key === "changes")
          return changes(root, String(base), req.query.head);
        if (key === "history") return history(root);
        if (key === "gitdiff")
          return { patch: diff(root, String(base), req.query.head) };
        if (key === "reindex")
          return enqueue({ root, name, full: req.query.full });
        watchers.get(root)?.();
        watchers.delete(root);
        if (req.query.enabled)
          watchers.set(
            root,
            observe(root, () => enqueue({ root, name })),
          );
        return { watching: watchers.has(root) };
      }
      if (!cached || active !== id) {
        cached = load(id);
        cached.links = adjacency(cached);
        active = id;
      }
      const g = cached;
      const { nodes, edges, warnings, calls, unresolved, model, files } = g;
      switch (key) {
        case "rename":
          return rename(g, node, name);
        case "navigate":
          return navigate(g, node, req.query.line, req.query.column);
        case "insights":
          return insights(g);
        case "overview":
          return {
            nodes,
            warnings,
            calls,
            unresolved,
            model,
            edges: edges.length,
            files: files.size,
          };
        case "graph":
          return { nodes, edges };
        case "compare":
          return compare(g, load(base));
        case "conversation":
          return conversation(id);
        case "chat": {
          const stream = new Readable({ read() {} });
          const write = (data: unknown) => {
            if (!stream.destroyed) stream.push(JSON.stringify(data) + "\n");
          };
          void respond(g, q, conversation(id), (delta) => write({ delta }))
            .then((done) => {
              db.prepare(
                "INSERT INTO conversations(snapshot,question,answer) VALUES(?,?,?)",
              ).run(id, q, done.answer);
              write({ done });
            })
            .catch(() => write({ error: "Unable to complete chat" }))
            .finally(() => stream.push(null));
          return reply.type("application/x-ndjson").send(stream);
        }
        case "ask":
          return ask(g, q);
      }
      if (!nodes[node]) throw Error("Unknown symbol");
      if (key === "source") return { text: files.get(nodes[node].path) };
      if (key === "impact") return walk(g, node, dir, depth || 2);
      if (!nodes[target]) throw Error("Unknown target");
      return { path: walk(g, node, "out", 12, target) };
    },
  });
}
await app.listen({ host: "127.0.0.1", port });
recover();
