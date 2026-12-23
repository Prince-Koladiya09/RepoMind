# RepoMind progress

This checklist records implementation and verification separately. Phase 1 implementation and local Windows verification are complete.

## Phase 1 · Foundation

- [x] Migrate the prototype to strict TypeScript npm workspaces and retain its existing entry points.
- [x] Establish typed configuration, structured logging, Fastify validation, and actionable errors.
- [x] Introduce versioned normalized SQLite storage, startup FTS5 verification, and a legacy database migration or re-index message.
- [x] Establish language adapters, persistent indexing jobs, worker execution, progress, cancellation, and recovery.
- [x] Set up the local React/Vite client, Vitest, Playwright, ESLint, Prettier and Windows/Linux CI.
- [x] Test existing features, including the six affected bookingFee callers, and remove demo controls from the main UI.
- [x] Run typecheck, lint, tests and build. Verify the fresh-install sequence with npm ci, npm test, npm run build and npm start.
- [x] Record verification results and Windows tryout steps.
- [x] Commit the phase.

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
- [ ] Record the phase commit and verify its GitHub branch ref. A GitHub remote was unavailable at the time of this report.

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

- [ ] Add dependent invalidation, a debounced watcher, and manual and full indexing modes.
- [ ] Support Git metadata, history, comparisons, renames and private GitHub credentials.
- [ ] Verify full and incremental parity, and record timings for a one-file edit in a 1,000-file fixture.
- [ ] Pass phase checks and commit.

## Phase 4 · Search and evaluation

- [ ] Implement ranked fusion, AST-aware chunks and bounded graph expansion.
- [ ] Add nomic prefixes, batched resumable embeddings and a cache keyed by hash and model digest.
- [ ] Measure optional reranking and commit evaluation results from at least 50 questions, including failures.
- [ ] Pass phase checks and commit.

## Phase 5 · AI assistant

- [ ] Stream repository conversations and enforce configured Ollama context budgets.
- [ ] Add bounded read-only tools, valid clickable citations and missing-evidence handling.
- [ ] Test repository instructions as untrusted data and verify behavior with Ollama unavailable.
- [ ] Pass phase checks and commit.

## Phase 6 · Change intelligence

- [ ] Map working-tree, staged, commit-range and pull request changes to symbols.
- [ ] Show callers, routes, exports, tests and heuristic risk reasons.
- [ ] Ship Markdown export, CLI exit codes, a PR comment action and confirmed rename patch application.
- [ ] Pass phase checks and commit.

## Phase 7 · Architecture insights

- [ ] Compute clusters, centrality, cycles, entry points and possible dead code.
- [ ] Trace route and CLI flows and document architecture with Mermaid and citations.
- [ ] Pass phase checks and commit.

## Phase 8 · Web interface

- [ ] Complete repository management, overview, code navigation, graph, search and chat, changes, insights and settings.
- [ ] Implement graph interaction, size limits and JSON, SVG and PNG exports.
- [ ] Cover loading, empty and error states, cancellation, keyboard access, themes and responsive layout.
- [ ] Pass Playwright import, search, source navigation, impact and deletion scenarios.
- [ ] Pass phase checks and commit.
