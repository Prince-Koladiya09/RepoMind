# RepoMind progress

This checklist records implementation and verification separately. Phases 1–8 are committed locally. The configured GitHub `origin` returned “Repository not found,” so publication and remote verification remain pending for every phase.

| Phase | Local commit | GitHub verification |
| --- | --- | --- |
| 1 | `6d28d09` | Pending |
| 2 | `7e9679f` | Pending |
| 3 | `8ee180a` | Pending |
| 4 | `e269f11` | Pending |
| 5 | `757d287` | Pending |
| 6 | `a71502a` | Pending |
| 7 | `a6f9b25` | Pending |
| 8 | `HEAD` at this checkpoint | Pending |

Run `npm run phases` to preview the committed checkpoints. With a configured GitHub `origin`, `npm run phases -- --push` publishes the commits in sequence to `origin/main` and verifies the remote branch after each push.

## Phase 1 · Foundation

- [x] Migrate the prototype to strict TypeScript npm workspaces and retain its existing entry points.
- [x] Establish typed configuration, structured logging, Fastify validation, and actionable errors.
- [x] Introduce versioned normalized SQLite storage, startup FTS5 verification, and a legacy database migration or re-index message.
- [x] Establish language adapters, persistent indexing jobs, worker execution, progress, cancellation, and recovery.
- [x] Set up the local React/Vite client, Vitest, Playwright, ESLint, Prettier and Windows/Linux CI.
- [x] Test existing features, including the six affected bookingFee callers, and remove demo controls from the main UI.
- [x] Run typecheck, lint, tests and build. Verify the fresh-install sequence with npm ci, npm test, npm run build and npm start.
- [x] Record verification results and Windows tryout steps.
- [x] Commit the phase locally.
- [ ] Verify the published GitHub branch ref.

### Verification on Windows

Node.js 24.15 and npm 11.12.1.

| Command | Result |
| --- | --- |
| `npm ci` | Installed 239 packages. npm reported zero advisories. |
| `npm run typecheck` | Passed. |
| `npm run lint` | Passed. |
| `npm test` | Passed all seven tests after fixing the initially failing duplicate search evidence regression. |
| `npm run build` | Passed the TypeScript and Vite 8 production build. |
| `npm start` | Started on loopback. GET `/state` returned HTTP 200. |
| `npm run test:e2e` | Passed one Chromium test. |
| POST `/upload` with a Git archive of the baseline Seatworks fixture | Indexed four files and 12 nodes. |
| `node packages/cli/cli.ts impact 1 bookingFee` | Returned six affected callers. The verification scan was subsequently deleted. |

Live GitHub import, Ollama and GPU operation, hosted CI, Linux and macOS remain unverified.

### Try it on Windows

From the repository root in PowerShell, run the following commands.

```powershell
npm ci
npm run build
npm start
```

Open http://127.0.0.1:4317 and import the absolute path to `test/fixtures/seatworks`. Search for `bookingFee` and inspect its affected callers.

Phase 2 addresses analysis accuracy, import normalization and skip handling, with defect regressions and an edge review across three public repositories.

## Phase 2 · Accurate analysis

- [x] Load project configurations, aliases and workspace packages.
- [x] Add graph edge types, stable symbol IDs, object and property functions, and possible implementation links.
- [x] Model server routes and static fetch links. Show evidence lines and confidence in the UI.
- [x] Normalize archive roots, apply nested ignore rules, and surface skip reasons.
- [x] Pass analysis defect regression tests and document 30 manually checked edges across three repositories.
- [x] Pass phase checks.
- [x] Commit the phase locally.
- [ ] Verify the published GitHub branch ref.

### Verification on Windows

| Command | Result |
| --- | --- |
| `npm test` | Passed all 24 tests. The regression run before implementation reported 17 failures. |
| `npm run typecheck` | Passed. |
| `npm run lint` | Passed. |
| `npm run build` | Passed. |
| `node .repomind/review.mjs` | Indexed pinned public archives for p-limit, Express and Zod. Manual review found 30 plausible static targets, with evidence precision, middleware attribution and abstract dispatch limitations. |

The manually reviewed edges, pinned revisions, and observed limitations are in [the Phase 2 edge review](EDGE-REVIEW.md).

### Try it on Windows

From the repository root in PowerShell, run `npm ci`, `npm run build`, and `npm start`. Open http://127.0.0.1:4317 and import a JavaScript or TypeScript folder or ZIP. Select a symbol and use **Dependencies** or **Affected callers** to inspect edge types, confidence and source lines. Check **Index** for skipped files and export the graph to inspect stable symbol IDs.

Phase 3 covers incremental indexing and Git integration.

## Phase 3 · Incremental indexing and Git

- [x] Implement dependent invalidation, a debounced watcher, and manual and full indexing modes.
- [x] Implement Git metadata, history, comparisons, rename detection and environment-based GitHub credentials.
- [x] Verify full and incremental analyzer parity, and record timings for a one-file edit in a 1,000-module fixture.
- [x] Pass phase checks.
- [x] Commit the phase locally.
- [ ] Verify the published GitHub branch ref.

### Verification on Windows

| Command or check | Result |
| --- | --- |
| `npm test` | Passed all 26 tests, including incremental parity. |
| `npm run typecheck` | Passed. |
| `npm run lint` | Passed. |
| `npm run build` | Passed. |
| One-file edit in a 1,000-module fixture | Warm incremental analysis took 156.63 ms versus 283.25 ms for full analysis. The graphs matched exactly, and the incremental run parsed and resolved one module. The timings cover analysis only. |
| Read Git metadata, history and revision diff for the local checkout | Branch `main`, HEAD `7e9679f`, three history entries, and a 55,973-character patch comparing `HEAD~1` with `HEAD`. |

Hosted GitHub, authenticated private imports and live file watcher behavior remain unverified.

### Try it on Windows

Run `npm ci`, `npm run build`, and `npm start` from the repository root. Open http://127.0.0.1:4317 and import the absolute path to a local checkout root. The [local API](DESIGN.md#local-api) describes how to request a re-index, toggle the watcher, and read Git history and patches.

Phase 4 covers search ranking and evaluation.

## Phase 4 · Search and evaluation

- [x] Implement ranked fusion, AST-aware chunks and bounded graph expansion.
- [x] Add nomic prefixes, batched resumable embeddings and a cache keyed by hash and model digest.
- [x] Evaluate four retrieval modes on 50 questions and report misses.
- [x] Pass phase checks.
- [ ] Measure an optional local reranker.
- [x] Commit the phase locally.
- [ ] Verify the published GitHub branch ref.

### Verification on Windows

| Command | Result |
| --- | --- |
| `npm run eval` | Passed. The [evaluation report](EVALUATION.md) includes Recall@5, Recall@10, MRR@10, latency and misses across three pinned repositories. |
| `npm test` | Passed all 28 tests. |
| `npm run typecheck` | Passed. |
| `npm run lint` | Passed. |
| `npm run build` | Passed. |

The vector benchmark used sparse token frequencies and cosine similarity. Live Ollama retrieval remains unverified.

### Try it on Windows

Run `npm ci`, `npm run build`, and `npm start` from the repository root. Import a local repository at http://127.0.0.1:4317 and search for a symbol or ask a question about the code. The next phase covers the AI assistant.

## Phase 5 · AI assistant

- [x] Stream repository conversations and apply a configurable Ollama context budget.
- [x] Add bounded read-only tools, clickable citations and missing-evidence handling.
- [x] Test citation rejection, repository instructions as untrusted data, and evidence fallback without live Ollama.
- [x] Pass phase checks.
- [x] Commit the phase locally.
- [ ] Verify the published GitHub branch ref.

### Verification on Windows

| Command | Result |
| --- | --- |
| `npm test` | Passed all 30 tests, including mocked streaming, citation and prompt injection regressions. |
| `npm run typecheck` | Passed. |
| `npm run lint` | Passed. |
| `npm run build` | Passed. |

A live Ollama model was unavailable. Real-model streaming, tool calls, and citation quality remain unverified.

### Try it on Windows

Run `npm ci`, `npm run build`, and `npm start`. Open http://127.0.0.1:4317, import a local repository and try a code question. To enable generated answers, start Ollama, configure the installed model in `CHAT_MODEL` in `.env`, and restart RepoMind. The next phase covers change intelligence.

## Phase 6 · Change intelligence

- [x] Implement working-tree, staged, commit-range and pull request change analysis.
- [x] Show callers by depth, routes, exports, tests and reasons for the heuristic score.
- [x] Add Markdown export, CLI exit codes, a PR comment action and rename patch previews.
- [x] Pass phase checks.
- [x] Commit the phase locally.
- [ ] Verify the published GitHub branch ref.

### Verification on Windows

| Command | Result |
| --- | --- |
| `node packages/cli/cli.ts changes . HEAD~1 HEAD` | Produced a Markdown report with a heuristic score of 65/100, which triggers exit code 2. |
| `npm test` | Passed all 32 tests. |
| `npm run typecheck` | Passed. |
| `npm run lint` | Passed. |
| `npm run build` | Passed. |

Hosted GitHub Actions and live pull request analysis remain unverified. Pull request analysis requires local copies of the Git objects for the base and head commits. Rename previews use the indexed source.

### Try it on Windows

Run `npm ci` and `npm run build`. From a Git checkout, run `node packages/cli/cli.ts changes . HEAD~1 HEAD`, or replace the first ref with `working` or `staged` to inspect local changes. The next phase covers architecture insights.

## Phase 7 · Architecture insights

- [x] Compute Louvain communities, PageRank centrality, cycles, entry points and possible dead code.
- [x] Trace static route and CLI flows and export architecture Markdown with Mermaid and source references.
- [x] Pass phase checks.
- [x] Commit the phase locally.
- [ ] Verify the published GitHub branch ref.

### Verification on Windows

| Command | Result |
| --- | --- |
| `npm test` | Passed all 33 tests. The architecture fixture checks a module cycle, a bounded CLI flow, a possible dead-code candidate, PageRank and an exported source reference. |
| `npm run typecheck` | Passed. |
| `npm run lint` | Passed. |
| `npm run build` | Passed. |

Route flows, browser navigation and Markdown download were outside the architecture fixture. The report describes static reachability and possible dead code.

### Try it on Windows

Run `npm ci`, `npm run build`, and `npm start`. Open http://127.0.0.1:4317, import a local repository, and open **Insights** to view the architecture report or export it as Markdown. The next phase covers the web interface.

## Phase 8 · Web interface

- [x] Complete repository management, overview, code navigation, graph, search and chat, changes, insights and settings.
- [x] Add graph expand-on-click, pan and zoom, type filters, display limits and JSON, SVG and PNG exports.
- [x] Add loading, empty and error states, cancellation, keyboard access, themes and responsive layout.
- [x] Pass Playwright import, search, source navigation, impact and deletion scenarios.
- [x] Pass unit tests, typecheck, lint and build.
- [x] Commit the phase locally.
- [ ] Verify the published GitHub branch ref.

### Verification on Windows

| Command | Result |
| --- | --- |
| `npm test` | Passed all 35 tests. |
| `npm run typecheck` | Passed. |
| `npm run lint` | Passed. |
| `npm run build` | Passed. |
| `npm run test:e2e` | Passed the Chromium scenario in 6.0 s. It covered folder import, source search, references, definition, impact, JSON/SVG/PNG graph downloads, insights, dark theme at 390 px and deletion. |
| `npm run phases` | Previewed the local checkpoint sequence with Git access. |

### Try it on Windows

Run `npm ci`, `npm run build`, and `npm start`. Open http://127.0.0.1:4317 and import a repository. Select a symbol in the source reader, then choose **Go to definition** or **Find references**. In **Graph**, expand a node, filter relationships or export the visible graph. Open **Settings** for theme, re-index and watch controls. The next phase covers MCP and CLI.
