import { DatabaseSync } from "node:sqlite";
import ts from "typescript";
import { mkdirSync } from "node:fs";
import { resolve, extname } from "node:path";
import { settings } from "./config.ts";
import { hash } from "./analyze.ts";
import { tokens } from "./engine.ts";
import type { Snapshot, Chunk } from "./types.ts";

mkdirSync(settings.dir, { recursive: true });
export const db = new DatabaseSync(resolve(settings.dir, "local.db"));
// FTS deletes can spill temporary data to an unwritable Windows temp folder.
db.exec("PRAGMA temp_store=MEMORY");
db.exec(
  "PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON",
);
try {
  db.exec(
    "CREATE VIRTUAL TABLE temp.probe USING fts5(body); DROP TABLE temp.probe",
  );
} catch {
  throw Error(
    "RepoMind requires SQLite FTS5. Install the official Node.js 24 build.",
  );
}
export function transaction<T>(fn: () => T) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
transaction(() => {
  const version = Number(db.prepare("PRAGMA user_version").get()?.user_version);
  if (version > 5)
    throw Error(
      "Database created by a newer RepoMind. Update RepoMind or choose a different DATA_DIR.",
    );
  if (!version)
    db.exec(`
 CREATE TABLE repositories(id INTEGER PRIMARY KEY,name TEXT UNIQUE NOT NULL);
 CREATE TABLE snapshots(id INTEGER PRIMARY KEY AUTOINCREMENT,repository INTEGER REFERENCES repositories,revision TEXT,created TEXT,warnings TEXT,calls INTEGER,unresolved INTEGER,model TEXT,modelDigest TEXT);
 CREATE TABLE files(snapshot INTEGER REFERENCES snapshots ON DELETE CASCADE,path TEXT,hash TEXT,language TEXT,source TEXT,PRIMARY KEY(snapshot,path));
 CREATE TABLE symbols(snapshot INTEGER REFERENCES snapshots ON DELETE CASCADE,id INTEGER,path TEXT,name TEXT,kind TEXT,start INTEGER,end INTEGER,parent INTEGER,digest TEXT,PRIMARY KEY(snapshot,id));
 CREATE TABLE edges(snapshot INTEGER REFERENCES snapshots ON DELETE CASCADE,src INTEGER,dst INTEGER,type TEXT,line INTEGER,confidence TEXT);
 CREATE INDEX edges_snapshot ON edges(snapshot);
 CREATE TABLE chunks(snapshot INTEGER REFERENCES snapshots ON DELETE CASCADE,ordinal INTEGER,id INTEGER,start INTEGER,end INTEGER,text TEXT,hash TEXT,PRIMARY KEY(snapshot,ordinal));
 CREATE VIRTUAL TABLE keywords USING fts5(terms,snapshot UNINDEXED,ordinal UNINDEXED);
 CREATE TRIGGER clear_keywords AFTER DELETE ON snapshots BEGIN DELETE FROM keywords WHERE snapshot=old.id; END;
 CREATE TABLE embeddings(hash TEXT,modelDigest TEXT,vector TEXT,PRIMARY KEY(hash,modelDigest));
 CREATE TABLE jobs(id INTEGER PRIMARY KEY AUTOINCREMENT,state TEXT,name TEXT,root TEXT,repo TEXT,data BLOB,status TEXT,result INTEGER,error TEXT);
 PRAGMA user_version=1;`);
  if (version < 2)
    db.exec(
      `ALTER TABLE symbols ADD COLUMN stableId TEXT; ALTER TABLE symbols ADD COLUMN qualifiedName TEXT; PRAGMA user_version=2;`,
    );
});
if (Number(db.prepare("PRAGMA user_version").get()?.user_version) < 3)
  transaction(() => {
    if (Number(db.prepare("PRAGMA user_version").get()?.user_version) < 3)
      db.exec(
        "ALTER TABLE snapshots ADD COLUMN root TEXT; ALTER TABLE snapshots ADD COLUMN branch TEXT; ALTER TABLE snapshots ADD COLUMN sha TEXT; ALTER TABLE jobs ADD COLUMN full INTEGER DEFAULT 0; PRAGMA user_version=3",
      );
  });
transaction(() => {
  db.exec(
    "CREATE TABLE IF NOT EXISTS conversations(id INTEGER PRIMARY KEY,snapshot INTEGER REFERENCES snapshots ON DELETE CASCADE,question TEXT,answer TEXT);CREATE TABLE IF NOT EXISTS resolution(snapshot INTEGER REFERENCES snapshots ON DELETE CASCADE,path TEXT,metadata TEXT,PRIMARY KEY(snapshot,path));PRAGMA user_version=5",
  );
});
export function conversation(snapshot: number) {
  return db
    .prepare(
      "SELECT question,answer,snapshot FROM conversations WHERE snapshot IN (SELECT id FROM snapshots WHERE repository=(SELECT repository FROM snapshots WHERE id=?)) ORDER BY id DESC LIMIT 30",
    )
    .all(snapshot)
    .reverse() as unknown as {
    question: string;
    answer: string;
    snapshot: number;
  }[];
}
export const legacy = db
  .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='scans'")
  .get()
  ? "Legacy snapshots remain in local.db. Re-index the original folders or archives to use them."
  : "";
interface Scan {
  root?: string;
  branch?: string;
  sha?: string;
  id: number;
  name: string;
  revision: string;
  created: string;
}
export const list = () =>
  db
    .prepare(
      "SELECT s.id,s.root,s.branch,s.sha,r.name,s.revision,s.created FROM snapshots s JOIN repositories r ON r.id=s.repository ORDER BY s.id DESC",
    )
    .all() as unknown as Scan[];
export function remove(id: number) {
  transaction(() => {
    if (!db.prepare("DELETE FROM snapshots WHERE id=?").run(id).changes)
      throw Error("Snapshot missing");
    db.exec(
      "DELETE FROM repositories WHERE id NOT IN (SELECT repository FROM snapshots); DELETE FROM embeddings AS e WHERE NOT EXISTS(SELECT 1 FROM chunks c JOIN snapshots s ON s.id=c.snapshot WHERE c.hash=e.hash AND s.modelDigest=e.modelDigest)",
    );
  });
}
export function save(
  name: string,
  revision: string,
  g: Omit<Snapshot, "keyword">,
  root?: string,
  git?: { branch: string; sha: string },
) {
  return transaction(() => {
    db.prepare("INSERT OR IGNORE INTO repositories(name) VALUES(?)").run(name);
    const id = Number(
      db
        .prepare(
          "INSERT INTO snapshots(repository,revision,created,warnings,calls,unresolved,model,modelDigest) SELECT id,?,?,?,?,?,?,? FROM repositories WHERE name=?",
        )
        .run(
          revision,
          new Date().toISOString(),
          JSON.stringify(g.warnings),
          g.calls,
          g.unresolved,
          g.model,
          g.modelDigest,
          name,
        ).lastInsertRowid,
    );
    if (root)
      db.prepare("UPDATE snapshots SET root=?,branch=?,sha=? WHERE id=?").run(
        root,
        git?.branch ?? null,
        git?.sha ?? null,
        id,
      );
    const file = db.prepare("INSERT INTO files VALUES(?,?,?,?,?)");
    for (const [path, text] of g.files)
      file.run(id, path, hash(text), extname(path).slice(1), text);
    const metadata = db.prepare("INSERT INTO resolution VALUES(?,?,?)");
    for (const [path, text] of g.files.configs ?? []) {
      if (
        !/(compilerOptions|extends)/.test(text) &&
        !/(^|\/)package\.json$/.test(path)
      )
        continue;
      const parsed = ts.parseConfigFileTextToJson(path, text).config;
      if (!parsed) continue;
      const { name, source, exports, module, main, types, compilerOptions } =
        parsed;
      const config = /(^|\/)package\.json$/.test(path)
        ? { name, source, exports, module, main, types }
        : { compilerOptions, extends: parsed.extends };
      metadata.run(id, path, JSON.stringify(config));
    }
    const sym = db.prepare("INSERT INTO symbols VALUES(?,?,?,?,?,?,?,?,?,?,?)");
    for (const n of g.nodes)
      sym.run(
        id,
        n.id,
        n.path,
        n.name,
        n.kind,
        n.start,
        n.end,
        n.parent ?? null,
        n.digest,
        n.stableId,
        n.qualifiedName,
      );
    const edge = db.prepare("INSERT INTO edges VALUES(?,?,?,?,?,?)");
    for (const e of g.edges)
      edge.run(id, e.from, e.to, e.type, e.line, e.confidence);
    const chunk = db.prepare("INSERT INTO chunks VALUES(?,?,?,?,?,?,?)");
    const fts = db.prepare("INSERT INTO keywords VALUES(?,?,?)");
    const vector = db.prepare("INSERT OR IGNORE INTO embeddings VALUES(?,?,?)");
    g.chunks.forEach((c, i) => {
      const key = hash(c.text);
      chunk.run(id, i, c.id, c.start, c.end, c.text, key);
      fts.run(tokens(c.text).join(" "), id, i);
      if (g.model) vector.run(key, g.modelDigest, JSON.stringify(g.vectors[i]));
    });
    return id;
  });
}
export function load(id: number): Snapshot {
  const meta = db.prepare("SELECT * FROM snapshots WHERE id=?").get(id);
  if (!meta) throw Error("Snapshot missing");
  const rows = (sql: string) => db.prepare(sql).all(id);
  const chunks = rows(
    "SELECT id,start,end,text FROM chunks WHERE snapshot=? ORDER BY ordinal",
  ) as unknown as Chunk[];
  return {
    warnings: JSON.parse(String(meta.warnings)),
    calls: Number(meta.calls),
    unresolved: Number(meta.unresolved),
    model: String(meta.model),
    modelDigest: String(meta.modelDigest),
    files: Object.assign(
      new Map(
        rows(
          "SELECT path,source FROM files WHERE snapshot=? ORDER BY rowid",
        ).map((r) => [String(r.path), String(r.source)]),
      ),
      {
        configs: new Map(
          rows("SELECT path,metadata FROM resolution WHERE snapshot=?").map(
            (r) => [String(r.path), String(r.metadata)],
          ),
        ),
      },
    ),
    nodes: rows(
      "SELECT id,path,name,kind,start,end,parent,digest,stableId,qualifiedName FROM symbols WHERE snapshot=? ORDER BY id",
    ).map((n) => ({
      ...n,
      parent: n.parent ?? undefined,
    })) as unknown as Snapshot["nodes"],
    edges: rows(
      'SELECT src AS "from",dst AS "to",type,line,confidence FROM edges WHERE snapshot=? ORDER BY rowid',
    ) as unknown as Snapshot["edges"],
    chunks,
    vectors: meta.model
      ? rows(
          "SELECT vector FROM chunks c JOIN snapshots s ON s.id=c.snapshot JOIN embeddings e ON c.hash=e.hash AND e.modelDigest=s.modelDigest WHERE snapshot=? ORDER BY ordinal",
        ).map((r) => JSON.parse(String(r.vector)))
      : [],
    keyword(terms) {
      if (!terms.length) return [];
      const match = [...new Set(terms)].map((t) => '"' + t + '"').join(" OR ");
      return db
        .prepare(
          "SELECT ordinal FROM keywords WHERE keywords MATCH ? AND snapshot=? ORDER BY rank,ordinal LIMIT 80",
        )
        .all(match, id)
        .map((r) => Number(r.ordinal));
    },
  };
}
