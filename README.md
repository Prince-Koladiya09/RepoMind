# RepoMind

RepoMind indexes JavaScript, JSX, TypeScript and TSX repositories locally so you can navigate source, search for evidence, trace dependencies and inspect the impact of changes.

## Quick start on Windows, Linux or macOS

Install Node.js 24.12 or later in the 24.x line with npm. Extract the ZIP, then open a terminal in the folder containing package.json.

```sh
npm ci
npm run build
npm start
```

Open http://127.0.0.1:4317 and use the folder import with the absolute path to your repository. An optional .env file can be absent. The initial installation needs internet. The core explorer then operates locally. Ctrl+C stops the server.

## Explore a repository

- Open a file or symbol in the explorer. Place the caret inside an identifier and choose **Go to definition** or **Find references**. The source reader also supports F12 and Shift+F12.
- In **Graph**, select nodes to expand relationships, filter by node or edge type, or export the visible graph as JSON, SVG or PNG.
- Use **Dependencies** to find affected callers or follow outgoing relationships. Select an edge to see its evidence line and confidence. In **Changes**, compare snapshots or analyze changes in a local Git checkout.
- Open **Insights** for dependency cycles, entry points, architecture flows and a Markdown export. **Index** lists skips and diagnostics and offers full graph JSON export and snapshot deletion.
- Open **Settings** to choose a light, dark or system theme. For an imported folder, you can enable watch mode or request an incremental or full re-index.

To try the explorer on the included Seatworks fixture, import the absolute path to `test/fixtures/seatworks`, search for `bookingFee`, and inspect its affected callers.

## Bring your own code

- Enter `owner/repo` to download a default branch archive from GitHub. Public imports can use codeload.github.com. For private code, import a local checkout or set `GITHUB_TOKEN` in the server process environment for authenticated GitHub downloads.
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

Without models, search and chat can show indexed evidence. With `CHAT_MODEL`, chat streams answers and opens citations at their source lines. Set `OLLAMA_URL` to choose a local chat endpoint and `NUM_CTX` to configure the context size.

## Operating limits

RepoMind checks for SQLite FTS5 at startup. Indexing jobs report progress and support cancellation. Queued and interrupted indexing work resumes when the server restarts. Pending ZIP uploads are temporarily stored in the jobs table until the job completes. Legacy scans are retained in the database. Re-import the original folder, archive, or GitHub repository to create a scan in the current format.

Designed for one local user. Source and vectors are stored unencrypted in .repomind/local.db. Only index projects you may read and retain. Discovery applies nested `.gitignore` rules and `.repomindignore`. It skips common dependency and output directories and reports reasons for skipped source, including oversized, binary, generated and syntactically invalid files. Exported graphs include names, paths and digests. The app has no multiuser access control. Keep it on loopback. Importing does not install or execute project code.

The archive limit is 32 MiB and 30,000 entries. Supported source is limited to 12 MiB, 2,500 files and 512 KiB per file. Source views show a window around the selection. Search inputs are capped at 1,000 characters. The explorer lists up to 350 filtered entries. The interactive graph displays up to 80 nodes and 180 edges. Trace searches up to 12 directed hops.

See [the design and local API](docs/DESIGN.md), [phase progress and publication status](docs/PROGRESS.md), and [search evaluation](docs/EVALUATION.md).
