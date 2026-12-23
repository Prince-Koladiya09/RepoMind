# Internals

RepoMind uses strict TypeScript and npm workspaces. Core contains discovery, analysis, indexing, storage and retrieval. Fastify validates server requests and serves the React/Vite web client on loopback. The client uses CodeMirror for source and Cytoscape for graph views. The CLI uses core directly, and the MCP workspace is reserved for the stdio integration.

## Import and storage

The local HTTP server sends one indexing job at a time to a Node worker. SQLite persists queue state so the server can pick up queued and interrupted jobs on restart. Clients can cancel work and poll for progress. The CLI uses the same indexer directly. Input is converted to a virtual file map. Sorted paths and source hashes form a content fingerprint independent of Git metadata. It is not a Git SHA. Identical latest snapshots with the same project label and embedding model return the previous ID. Changed snapshots rebuild the compiler graph to account for cross-file dependencies and reuse identical embedding inputs from the previous snapshot.

Versioned SQLite migrations create normalized records for repositories, snapshots, files, symbols, edges, chunks, embeddings and jobs in `.repomind/local.db`. FTS5 provides keyword search and is checked at startup. The previous scan storage is retained for legacy databases. Re-import the original source to create a snapshot in the current schema. Saving multiple snapshots increases disk usage. Delete superseded versions via Index.

## Resolution

The JavaScript and TypeScript adapter builds a TypeScript Program using a virtual host. A first traversal records file roots, declarations and source locations. The second traversal resolves imports, calls, constructors and type references. Numeric IDs are local to a snapshot. A directed edge points from caller to callee or importer to dependency. Its line number belongs to the originating file. Containment edges appear in exports and are excluded from reachability. Reverse breadth-first search finds possible dependents with one shortest path per node. Cycles terminate using a visited set. It takes O(V + E) traversal work plus the cost of retaining paths.

The compiler uses fixed bundler resolution and does not load tsconfig aliases, external packages or ambient libraries. Dynamic dispatch, callbacks, HTTP boundaries, database interactions and runtime framework wiring can be missed or attributed to enclosing symbols. Some edges resolve to declarations rather than actual runtime implementations. Unresolved counts include calls to libraries. Changes matches by path, parent name, symbol name and kind. Overloads and duplicate names may collapse. Renames appear as removal and addition. Review reachable callers to assess the practical impact of a change.

## Retrieval

Core indexes overlapping windows of up to 48 lines within each symbol and file, capped at 4,000 characters per window. Terms are split at camel case and punctuation. FTS5 supplies BM25 keyword ranking. Optional Ollama embeddings are scored with a linear dot product scan, assuming unit vectors. Reciprocal rank fusion uses a constant of 60 and up to 80 items from each ranking. Identifier matches receive a boost and file chunks a small penalty. Six unique seed symbols are expanded one hop to at most 12 evidence items. Each model excerpt is capped at 1,600 characters. The graph expansion records directional evidence, while the source card opens the retrieved symbol. Numeric model references are checked for range. Unsupported explanations remain possible.

## Local API

Send X-RepoMind: 1 on each request. Query the server from the local UI origin. GET /state returns the current job and saved scans. POST /folder?root=... accepts an absolute local folder path. POST /github?repo=owner/repo accepts a public repository name, and POST /upload?name=project.zip accepts raw ZIP bytes. Import requests start asynchronous work. Poll /state for progress and completion. POST /cancel cancels indexing work.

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
