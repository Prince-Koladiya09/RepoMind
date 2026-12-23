# Internals

RepoMind uses strict TypeScript and npm workspaces. Core contains discovery, analysis, indexing, storage and retrieval. Fastify validates server requests and serves the React/Vite web client on loopback. The client uses CodeMirror for source and Cytoscape for graph views. The CLI uses core directly, and the MCP workspace is reserved for the stdio integration.

## Import and storage

The local HTTP server sends one indexing job at a time to a Node worker. SQLite persists queue state so the server can pick up queued and interrupted jobs on restart. Clients can cancel work and poll for progress. The CLI uses the same indexer directly. Input is converted to a virtual file map. Sorted paths and source hashes form a content fingerprint independent of Git metadata. It is not a Git SHA. Identical latest snapshots with the same project label and embedding model return the previous ID. Changed snapshots rebuild the compiler graph to account for cross-file dependencies and reuse identical embedding inputs from the previous snapshot.

Versioned SQLite migrations create normalized records for repositories, snapshots, files, symbols, edges, chunks, embeddings and jobs in `.repomind/local.db`. FTS5 provides keyword search and is checked at startup. The previous scan storage is retained for legacy databases. Re-import the original source to create a snapshot in the current schema. Saving multiple snapshots increases disk usage. Delete superseded versions via Index.

Archive discovery strips one shared enclosing directory so that snapshots can be compared across archives with different root names. Discovery applies nested `.gitignore` rules and `.repomindignore`. It reports skip reasons for oversized, binary, generated and syntactically invalid source files.

## Resolution

The JavaScript and TypeScript adapter reads `tsconfig.json` and `jsconfig.json` through the virtual file host. It resolves configuration inheritance and uses project `paths` and `baseUrl` settings when resolving modules. Workspace package resolution uses manifests and source available in the import. Installed dependencies outside the imported source and runtime module resolution can leave references unresolved.

A first traversal records file roots, declarations and source locations, including callable object properties and class fields. The adapter records call, construct, JSX render, callback reference, import, re-export, inheritance, implementation, override and type usage edges. Construction targets the class declaration, including classes with implicit constructors. Every edge has an evidence line in its originating file and a confidence of `exact`, `inferred` or `possible`. Containment edges appear in exports and are excluded from reachability. Reverse breadth-first search finds possible dependents with one shortest path per node. A visited set terminates cycles. Traversal takes O(V + E) work plus the cost of retaining paths.

Symbols expose a qualified declaration name in `qualifiedName` and derive `stableId` from relative path, qualified name, kind and signature. Graph traversal also uses a numeric `id` local to the snapshot. Changes uses stable symbol identity across snapshots. A path, qualified name or signature change can appear as a removal and addition.

Interface dispatch can add `possible` edges to matching implementations in the indexed source. The adapter recognizes static Express and Fastify route declarations and Next.js route conventions. It can connect static `fetch` calls to matching routes and attribute calls in recognized inline handlers to their route. Computed URLs, runtime registration and dynamic dispatch can leave links unresolved or ambiguous. Unresolved counts also include library calls.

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
