import { DatabaseSync } from "node:sqlite";
import { gzipSync, gunzipSync } from "node:zlib";
import { serialize, deserialize } from "node:v8";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
const dir = resolve(process.env.DATA_DIR || ".repomind");
mkdirSync(dir, { recursive: true });
const db = new DatabaseSync(resolve(dir, "local.db"));
db.exec(
  "PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS scans(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, revision TEXT, created TEXT, data BLOB)",
);
export const list = () =>
  db
    .prepare("SELECT id,name,revision,created FROM scans ORDER BY id DESC")
    .all();
export const remove = (id) =>
  db.prepare("DELETE FROM scans WHERE id=?").run(id);
export const save = (name, rev, data) =>
  db
    .prepare("INSERT INTO scans(name,revision,created,data) VALUES(?,?,?,?)")
    .run(name, rev, new Date().toISOString(), gzipSync(serialize(data)))
    .lastInsertRowid;
export function load(id) {
  const row = db.prepare("SELECT data FROM scans WHERE id=?").get(id);
  if (!row) throw Error("Snapshot missing");
  return deserialize(gunzipSync(row.data));
}
