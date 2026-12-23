import { Worker } from "node:worker_threads";
import { db } from "../core/store.ts";
import type { Input } from "../core/types.ts";
type Job = { status?: string; id?: number; error?: string };
let current: { key: number; worker: Worker } | undefined;
export function state(): Job {
  const row = db
    .prepare(
      "SELECT * FROM jobs ORDER BY CASE state WHEN 'running' THEN 0 WHEN 'queued' THEN 1 ELSE 2 END,id DESC LIMIT 1",
    )
    .get();
  if (!row) return {};
  return row.error
    ? { error: String(row.error) }
    : row.result
      ? { id: Number(row.result) }
      : { status: String(row.status) };
}
export function enqueue(input: Input) {
  db.prepare(
    "INSERT INTO jobs(state,name,root,repo,data,status) VALUES('queued',?,?,?,?,'Queued')",
  ).run(input.name, input.root ?? null, input.repo ?? null, input.data ?? null);
  dispatch();
  return state();
}
export function recover() {
  db.exec(
    "UPDATE jobs SET state='queued',status='Restarting' WHERE state='running'",
  );
  dispatch();
}
function finish(key: number, result: Job) {
  if (current?.key !== key) return;
  db.prepare(
    "UPDATE jobs SET state=?,data=NULL,status=NULL,result=?,error=? WHERE id=?",
  ).run(
    result.error ? "failed" : "done",
    result.id ?? null,
    result.error ?? null,
    key,
  );
  current = undefined;
  dispatch();
}
function dispatch() {
  if (current) return;
  const input = db
    .prepare(
      "SELECT id,name,root,repo,data FROM jobs WHERE state='queued' ORDER BY id LIMIT 1",
    )
    .get();
  if (!input) return;
  const key = Number(input.id);
  db.prepare(
    "UPDATE jobs SET state='running',status='Starting' WHERE id=?",
  ).run(key);
  const worker = new Worker(
    new URL(
      import.meta.url.endsWith(".ts")
        ? "../core/worker.ts"
        : "../core/worker.js",
      import.meta.url,
    ),
    { workerData: input, resourceLimits: { maxOldGenerationSizeMb: 1536 } },
  );
  current = { key, worker };
  worker.on("message", (result: Job) => {
    if (result.status)
      db.prepare("UPDATE jobs SET status=? WHERE id=? AND state='running'").run(
        result.status,
        key,
      );
    else finish(key, result);
  });
  worker.on("error", (error) => finish(key, { error: String(error) }));
  worker.on("exit", () =>
    finish(key, { error: "Indexing interrupted. Retry the import." }),
  );
}
export async function cancel() {
  if (!current) throw Error("No active import");
  const { worker, key } = current;
  worker.removeAllListeners("exit");
  worker.removeAllListeners("message");
  await worker.terminate();
  finish(key, { error: "Import cancelled" });
  return state();
}
