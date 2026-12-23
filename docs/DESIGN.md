# Internals

RepoMind uses strict TypeScript and npm workspaces. Core contains discovery, analysis, indexing, storage and retrieval. Fastify validates server requests and serves the React/Vite web client on loopback. The client uses CodeMirror for source and Cytoscape for graph views. The CLI uses core directly, and the MCP workspace is reserved for the stdio integration.

## Import and storage

The local HTTP server sends one indexing job at a time to a Node worker and reuses an idle worker for subsequent jobs. SQLite persists queue state so the server can pick up queued and interrupted jobs on restart. Clients can cancel work and poll for progress. The CLI uses the same indexer directly. Input is converted to a virtual file map. The snapshot fingerprint combines sorted source and configuration hashes with discovery warnings, the checkout path and any available Git metadata. With the same fingerprint and embedding model digest, an ordinary import returns the previous snapshot ID. Indexing reuses identical embedding inputs from the previous snapshot when the model digest matches.

Versioned SQLite migrations create normalized records for repositories, snapshots, files, symbols, edges, chunks, embeddings and jobs in `.repomind/local.db`. FTS5 provides keyword search and is checked at startup. The previous scan storage is retained for legacy databases. Re-import the original source to create a snapshot in the current schema. Saving multiple snapshots increases disk usage. Delete superseded versions via Index.

Archive discovery strips one shared enclosing directory so that snapshots can be compared across archives with different root names. Discovery applies nested `.gitignore` rules and `.repomindignore`. It reports skip reasons for oversized, binary, generated and syntactically invalid source files.

## Incremental indexing and Git

The warm worker caches analyzer state for its most recent local root. Every indexing job still discovers and reads source and reconstructs the symbol graph. Incremental analysis reuses unchanged TypeScript source files and per-file reference edges. Changes invalidate the affected files and their cached dependents. Project configuration and source file set changes, as well as source patterns that can affect project-wide bindings, trigger wider reference resolution. Full indexing clears the analyzer cache. The cache is in memory, so a new worker starts cold. ZIP and GitHub imports use full analysis.

The local watcher uses recursive filesystem events and waits 350 ms after the last eligible event before queueing an index. The watch registration lives in the server process. Manual indexing can request an incremental or full run for a local snapshot.

When a folder is the root of a Git checkout and Git is available, indexing stores the branch and HEAD SHA with the snapshot. The history endpoint reads up to 100 recent commits from the live checkout. The diff endpoint supports working-tree and staged patches or two local commit or branch refs. Git's rename detection applies to the patch. Snapshot comparisons continue to match symbols by stable ID.

GitHub imports download the default branch archive. An optional `GITHUB_TOKEN` from the server process environment authenticates the GitHub API request for private repositories. RepoMind stores the repository name in a queued job and reads the token from the environment when downloading. A private checkout obtained using local Git can also be imported through its folder path.

## Change intelligence

Change analysis maps old and new diff hunks to overlapping symbols, then follows incoming graph edges and records the shortest depth to affected callers. The report lists affected routes, potential exports and linked tests. Export detection uses declaration text, and test detection uses paths. The heuristic score lists its contributing factors, including direct fan-in, public API or routes, absent linked tests and low-confidence edges.

Use `node packages/cli/cli.ts changes . working HEAD` for working-tree changes, `staged HEAD` for staged changes, or two Git refs for a revision comparison. The command prints Markdown and exits with code 2 for a heuristic score of at least 60. A base of `pr/<number>` looks up the pull request through the GitHub origin and requires both referenced commits to be available locally. The GitHub Action runs the tool from the base revision, fetches the PR head as Git objects, and posts the report.

Rename previews use the TypeScript language service over indexed snapshot sources. They return file and line references together with a unified patch for review. Refresh the snapshot if source has changed since it was indexed.

## Architecture insights

Louvain clusters files using cross-file relationships. Strongly connected groups with multiple files identify circular dependencies. PageRank ranks the top 25 non-file symbols using call, construct, render and callback-reference edges. Entry points include indexed routes and files identified from common CLI or server names, a `bin` directory or a shebang.

Execution flows follow the static symbol graph from these entry points. The report keeps up to 200 paths, with up to ten symbols per path and ten branches per expansion. Possible dead code lists functions, methods and classes with no incoming indexed references and no export marker on the declaration line. Dynamic dispatch, indirect exports and calls from outside the indexed source can affect both results.

The Insights tab links to indexed source. Its Markdown export includes source paths and lines and a Mermaid diagram of up to 15 flows. If the analyzer finds no flows, the diagram lists up to ten central symbols.

## Resolution

The JavaScript and TypeScript adapter reads `tsconfig.json` and `jsconfig.json` through the virtual file host. It resolves configuration inheritance and uses project `paths` and `baseUrl` settings when resolving modules. Workspace package resolution uses manifests and source available in the import. Installed dependencies outside the imported source and runtime module resolution can leave references unresolved.

A first traversal records file roots, declarations and source locations, including callable object properties and class fields. The adapter records call, construct, JSX render, callback reference, import, re-export, inheritance, implementation, override and type usage edges. Construction targets the class declaration, including classes with implicit constructors. Every edge has an evidence line in its originating file and a confidence of `exact`, `inferred` or `possible`. Containment edges appear in exports and are excluded from reachability. Reverse breadth-first search finds possible dependents with one shortest path per node. A visited set terminates cycles. Traversal takes O(V + E) work plus the cost of retaining paths.

Symbols expose a qualified declaration name in `qualifiedName` and derive `stableId` from relative path, qualified name, kind and signature. Graph traversal also uses a numeric `id` local to the snapshot. Changes uses stable symbol identity across snapshots. A path, qualified name or signature change can appear as a removal and addition.

Interface dispatch can add `possible` edges to matching implementations in the indexed source. The adapter recognizes static Express and Fastify route declarations and Next.js route conventions. It can connect static `fetch` calls to matching routes and attribute calls in recognized inline handlers to their route. Computed URLs, runtime registration and dynamic dispatch can leave links unresolved or ambiguous. Unresolved counts also include library calls.

## Retrieval

Core assigns each source line to its innermost indexed symbol or the file. It groups adjacent lines with the same owner into spans of up to 48 lines and splits span text into segments of up to 3,500 characters. Names and paths accompany each chunk. FTS5 supplies BM25 keyword ranking. Hybrid search fuses BM25, exact identifier matches and optional vector scores with reciprocal rank fusion.

Ollama embedding requests batch up to 16 chunks and use the `search_document:` and `search_query:` prefixes for nomic-embed-text. The persistent cache uses the chunk content hash and model digest, allowing indexing to reuse completed embeddings after interruption. Graph search expands one hop from the three highest-ranked seed symbols and prioritizes edges by type and confidence within an estimated token budget. Evidence records the call site where available.

The [search evaluation](EVALUATION.md) reports results and misses for BM25, vector, hybrid and hybrid plus graph across 50 questions. Its offline vector baseline uses cosine similarity over sparse token frequencies. Live Ollama retrieval remains unverified.

## AI assistant

The assistant streams complete answer lines over a newline-delimited JSON response. It accepts citation numbers only when they refer to evidence actually sent in the current prompt. The web client can open those citations at the indexed file and line span. When evidence is missing, the assistant reports “Not found in the code.” If Ollama is disabled or unavailable, the web client can still display indexed evidence.

SQLite stores exchanges across snapshots for each repository. The conversation endpoint returns the latest 30 in chronological order. The prompt can include the last three exchanges when they fit. Source, tool results and history are treated as untrusted prompt data. The assistant allows up to three read-only tool calls before a final model request. Tools are search, read file, callers, callees and trace.

`CHAT_MODEL` selects the chat model. `OLLAMA_URL` controls the chat endpoint and accepts local HTTP origins, with a default of `http://127.0.0.1:11434`. `NUM_CTX` defaults to 8192, accepts integer values from 2048 to 131072, and is sent as Ollama's `num_ctx` option. The assistant budgets serialized prompt bytes and reserves room for generation. Tool calls require a context of at least 4096. The embedding client uses its own default loopback endpoint.

## Web interface

The repository selector opens a stored snapshot. Its overview includes source, symbol and relationship counts. Settings stores the browser's light, dark or system theme preference and exposes watch, incremental re-index and full re-index controls for local folders. Watch registration lives in the server process.

The CodeMirror reader requests definitions and references at the caret using one-based coordinates from the full source file. The server runs the TypeScript language service over the indexed snapshot. A single definition opens at its source line. Multiple definitions and references appear as selectable file and line locations. The reader accepts F12 for definition and Shift+F12 for references.

The graph starts from the selected symbol. Expanding nodes and filtering node or edge types changes the displayed subgraph. It displays up to 80 nodes and 180 edges, supports pointer and keyboard pan and zoom, and exports the visible graph as JSON, SVG or PNG. The Index tab separately exports the full snapshot graph as JSON.

## Local API

Send X-RepoMind: 1 on each request. Query the server from the local UI origin. GET /state returns the current job and saved scans. POST /folder?root=... accepts an absolute local folder path. POST /github?repo=owner/repo accepts a GitHub repository name, and POST /upload?name=project.zip accepts raw ZIP bytes. Import requests start asynchronous work. Poll /state for progress and completion. POST /cancel cancels indexing work.

The following GET routes take id as the snapshot parameter.

| Route | Extra query parameters |
| --- | --- |
| /overview | none |
| /source | node |
| /navigate | node, line and column (one-based coordinates in the full indexed file) |
| /ask | q, returns indexed evidence |
| /conversation | none, returns the latest 30 stored exchanges |
| /impact | node, dir=in or out, depth=1..6 |
| /trace | node, target |
| /compare | base snapshot ID |
| /graph | none |
| /history | none |
| /gitdiff | base and head refs, or base=working or base=staged with head=HEAD |
| /changes | base and head refs, or base=working, base=staged or base=pr/&lt;number&gt; with head=HEAD |
| /rename | node and name |
| /insights | none |

POST /delete?id=... removes an indexed snapshot. POST /reindex?id=...&full=false queues a local re-index. Set full=true to clear the analysis cache before indexing. POST /watch?id=...&enabled=true enables the local watcher, and enabled=false stops it.

POST /chat?id=...&q=... streams `application/x-ndjson`. Each line has a `delta` string, a final `done` result with evidence and any warning, or an `error` message if the chat fails.
