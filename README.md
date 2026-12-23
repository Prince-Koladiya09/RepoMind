# RepoMind

An interactive source explorer for local JavaScript, JSX, TypeScript and TSX repositories. Import the included Seatworks fixture to follow a price change from the original calculation to the checkout and receipt.

## Quick start on Windows, Linux or macOS

Install Node.js 24.12 or later in the 24.x line with npm. Extract the ZIP, then open a terminal in the folder containing package.json.

```sh
npm ci
npm run build
npm start
```

Open http://127.0.0.1:4317 and use the folder import with the absolute path to your repository. An optional .env file can be absent. The initial installation needs internet. The core explorer then operates locally. Ctrl+C stops the server.

## Explore the Seatworks fixture

1. Import the repository folder at `test/fixtures/seatworks`, then search for `Where is bookingFee calculated?`. Click the first evidence card to read the fee formula in pricing.ts.
2. Click bookingFee in the explorer and choose Affected callers with four hops. The fixture contains six downstream consumers by reverse traversal. The path starts at receipt, runs through createOrder, checkout and totalCost, and ends at bookingFee. Click an edge label in the path list to see its call site.
3. Select receipt and trace to bookingFee. Use the numeric symbol ID from the current snapshot if names collide. Switch to Dependencies to explore outward. Files have their own import graph. Select a file heading to follow imports.
4. Change 0.05 to 0.07 in test/fixtures/seatworks/pricing.ts on disk, then import the same folder again. In Changes choose your earlier snapshot. Click a modified symbol to inspect callers. Revert the fixture when done.
5. Under Index check unresolved counts and file skip warnings. Export the graph for analysis or delete a snapshot. Exports include the snapshot-local numeric `id` alongside each symbol's `stableId` and `qualifiedName`.

## Bring your own code

- GitHub downloads a public default branch from codeload.github.com. Enter owner/repo. For private code import a local checkout using its folder path or the CLI. No GitHub credentials required.
- Import ZIP reads supported files in memory and strips one enclosing directory when all entries share it. Use the same ZIP filename for related scans to keep them under the same project label. Avoid bundling dependencies.
- CLI and browser share the same data directory when launched from this folder. Reload after CLI imports. Use the ID printed during indexing instead of 1 where appropriate.

```sh
npm run cli -- index test/fixtures/seatworks Seatworks
npm run cli -- list
npm run cli -- ask 1 "Where is bookingFee calculated?"
npm run cli -- impact 1 bookingFee
node packages/cli/cli.ts export 1 > graph.json
```

## Optional local GraphRAG

Install and start Ollama on this machine. Pick models that fit your hardware. Example commands for Ollama are below.

```sh
ollama pull nomic-embed-text
ollama pull qwen2.5-coder:7b
```

Copy .env.example to .env and uncomment EMBED_MODEL and CHAT_MODEL. Restart the server and reimport the project to create an embedded snapshot. Both options work individually. If a model fails during indexing, install it or disable EMBED_MODEL, restart and try again. Previously indexed data remains available. On re-index, RepoMind checks the embedding model digest when deciding whether to reuse cached embeddings.

Without models the answer panel displays ranked matches and resolved connections. With CHAT_MODEL it requests an explanation from localhost and checks citation numbers against retrieved evidence. Verify factual support by clicking the evidence. A valid number alone cannot establish correctness.

## Operating limits

RepoMind checks for SQLite FTS5 at startup. Indexing jobs report progress and support cancellation. Queued and interrupted indexing work resumes when the server restarts. Pending ZIP uploads are temporarily stored in the jobs table until the job completes. Legacy scans are retained in the database. Re-import the original folder, archive, or GitHub repository to create a scan in the current format.

Designed for one local user. Source and vectors are stored unencrypted in .repomind/local.db. Only index projects you may read and retain. Discovery applies nested `.gitignore` rules and `.repomindignore`. It skips common dependency and output directories and reports reasons for skipped source, including oversized, binary, generated and syntactically invalid files. Exported graphs include names, paths and digests. The app has no multiuser access control. Keep it on loopback. Importing does not install or execute project code.

The archive limit is 32 MiB and 30,000 entries. Supported source is limited to 12 MiB, 2,500 files and 512 KiB per file. Large generated modules can exhaust memory sooner. Source views show a window around the selection. Search inputs are capped at 1,000 characters. The explorer lists up to 350 filtered entries. The graph shows 30 neighbors, the path list 150 results and Changes 500 rows. Trace searches up to 12 directed hops.

Read docs/DESIGN.md for decisions, API and limitations. See docs/RESEARCH.md for the public projects reviewed.
