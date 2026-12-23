# Internals

## Import and storage

The local HTTP server sends one indexing job at a time to a Node worker. The CLI uses the same indexer directly. Input is converted to a virtual file map. Sorted paths and source hashes form a content fingerprint independent of Git metadata. It is not a Git SHA. Identical latest snapshots with the same project label and embedding model return the previous ID. Changed snapshots rebuild the compiler graph to account for cross-file dependencies and reuse identical embedding inputs from the previous snapshot.

SQLite stores a single compressed V8 payload per snapshot. Only completed results are inserted. The browser server retains the most recently opened graph and builds its term postings lazily. Keeping many snapshots increases disk usage. Changing runtime versions may require reindexing. Delete superseded versions via Index.

## Resolution

src/analyze.js builds a TypeScript Program using a virtual host. A first traversal records file roots, declarations and source locations. The second traversal resolves imports, calls, constructors and type references. Numeric IDs are local to a snapshot. A directed edge points from caller to callee or importer to dependency. Its line number belongs to the originating file. Containment edges appear in exports and are excluded from reachability. Reverse breadth-first search finds possible dependents with one shortest path per node. Cycles terminate using a visited set. It takes O(V + E) traversal work plus the cost of retaining paths.

The compiler uses fixed bundler resolution and does not load tsconfig aliases, external packages or ambient libraries. Dynamic dispatch, callbacks, HTTP boundaries, database interactions and runtime framework wiring can be missed or attributed to enclosing symbols. Some edges resolve to declarations rather than actual runtime implementations. Unresolved counts include calls to libraries. Changes matches by path, parent name, symbol name and kind. Overloads and duplicate names may collapse. Renames appear as removal and addition. A reachable caller is a review candidate, not a prediction of breakage.

## Retrieval

src/engine.js indexes overlapping windows of up to 48 lines within each symbol and file, capped at 4,000 characters per window. Terms are split at camel case and punctuation. BM25 uses k1=1.2 and b=0.75. Optional Ollama embeddings are scored with a linear dot product scan, assuming unit vectors. Reciprocal rank fusion uses a constant of 60 and up to 80 items from each ranking. Identifier matches receive a boost and file chunks a small penalty. Six unique seed symbols are expanded one hop to at most 12 evidence items. Each model excerpt is capped at 1,600 characters. The graph expansion records directional evidence, while the source card opens the retrieved symbol. Numeric model references are checked for range. Unsupported explanations remain possible.

## Local API

Send X-RepoMind: 1 on each request. Query the server from the local UI origin. GET /state returns the current job and saved scans. POST /demo, POST /github?repo=owner/repo and POST /upload?name=project.zip (raw ZIP bytes) start asynchronous work. Poll /state until job.id or job.error appears.

The following GET routes take id as the snapshot parameter.

| Route | Extra query parameters |
| --- | --- |
| /overview | none |
| /source | node |
| /ask | q |
| /impact | node, dir=in or out, depth=1..6 |
| /trace | node, target |
| /compare | base snapshot ID |
| /graph | none |

POST /delete?id=... removes an indexed snapshot.
