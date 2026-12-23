# RepoMind development plan

RepoMind indexes source locally, stores a queryable snapshot, and connects changes and questions to source evidence. Windows 11 and Node.js 24 are the primary platform. Linux and macOS should remain supported. The application binds to 127.0.0.1 and treats indexed source as data.

## Architecture

- Strict TypeScript npm workspaces. Core owns discovery, language adapters, snapshots, jobs, the symbol graph, search, and Ollama integration. Server owns Fastify schemas and serves the local React/Vite build. Web owns browsing and visualization. CLI and MCP expose the same core capabilities through their respective entry points.
- A language adapter provides `discover`, `parse`, `extractSymbols`, and `resolveReferences`. The TypeScript compiler adapter handles JavaScript and TypeScript. The graph records edge type, confidence, and evidence line.
- Versioned SQLite migrations manage repositories, snapshots, files, symbols, edges, chunks, embeddings, and jobs. Store content hashes and model digests for reuse and verify FTS5 at startup. Run indexing and other heavy work in workers. Persist job state for progress, cancellation, and recovery after interruption.
- Package the web assets locally. Use Vitest for unit and integration testing, Playwright for end-to-end tests, ESLint and Prettier for code checks, and GitHub Actions on Windows and Linux. Confirm current library APIs against official documentation and pin dependencies.

## Delivery phases

1. **Foundation.** Move the prototype into strict workspaces and preserve repository import, analysis, search, impact, snapshot comparison, CLI, and optional Ollama integration. Introduce typed config, structured logging, clear errors, and either support legacy databases or give users explicit re-index instructions. Keep the bookingFee fixture and its six affected callers as a regression. Verify typecheck, lint, and the fresh-install test, build, and start sequence.
2. **Accurate analysis.** Read all project configurations, including inheritance, aliases, and workspace packages. Expand graph coverage to calls, constructs, JSX renders, callback references, imports, re-exports, inheritance, overrides, and type usage. Model object and class-property functions, possible interface implementations, Express, Fastify and Next.js routes, and static fetch links. Use stable IDs, show confidence and source evidence, normalize archive roots, honor nested ignores, and report skipped files. Test the reported defects and review 30 edges across three public repositories of different sizes.
3. **Incremental indexing and Git.** Reparse changed files and recompute affected dependencies. Test parity with full indexing and measure both on a 1,000-file fixture. Add a debounced watcher, manual and full indexing, branch and commit metadata, history, comparisons, and rename detection. Use environment credentials or local Git for private GitHub repositories and keep credentials out of storage and logs.
4. **Search and evaluation.** Fuse exact symbol, FTS5 BM25, and vector rankings. Build AST-aware chunks, batch and resume embeddings with model-aware caching and nomic prefixes, and expand graph evidence within a token budget. Retain a local reranker only if measured results improve. Commit `npm run eval` results across at least 50 questions, including failures, Recall@5, Recall@10, MRR and latency for all four requested search configurations.
5. **AI assistant.** Stream repository-scoped conversations. Configure model, endpoint and context size, explicitly set `num_ctx`, and budget prompts. Offer bounded read-only search, file, caller, callee and trace tools. Validate clickable source citations, handle missing evidence, test untrusted repository instructions, and surface Ollama availability.
6. **Change intelligence.** Map working-tree and staged diffs, commit ranges and PRs to symbols. Show caller depth, affected routes and exports, related tests, and reasons behind a heuristic risk score. Export Markdown, add CLI exit codes and a GitHub Action for PR comments, and generate rename patches for review with confirmation before writes.
7. **Architecture insights.** Compute Louvain module clusters, PageRank centrality, cycles, entry points and possible dead code. Trace flows from routes and CLI entry points. Generate architecture documentation using source citations and Mermaid diagrams.
8. **Web interface.** Complete repository import and management, dashboard, file browsing and code navigation, graph, search and chat, change impact, insights, and settings. Provide graph navigation, filtering, controlled expansion, and JSON, SVG and PNG export. Support loading, empty and error states, job cancellation, keyboard access, themes, and responsive layout. Cover import, search, opening source, impact and deletion with Playwright.

The later specification reserves phases 9–11 for MCP and CLI completion, additional language adapters, and hardening and release. Multi-user accounts, cloud hosting, and billing are outside the version scope.

## Risks

- TypeScript resolution varies across project boundaries, inferred types, and dynamic framework patterns. Mark ambiguity explicitly and check graph results against real source.
- Incremental updates can retain stale edges when a symbol moves or a project configuration changes. Test equivalence with full indexing across edits, deletions, renames and config changes.
- SQLite and Ollama capabilities can vary by installation. Check FTS5 at startup and keep deterministic search usable with Ollama unavailable.
- Large or malformed archives, symlinks, and unusual encodings can affect availability and filesystem boundaries. Validate inputs, surface skips, and keep work interruptible.
- Local model context and GPU memory can limit answer quality. Measure retrieval separately and enforce the configured context budget.

## Phase gates

Complete one phase at a time. Reproduce fixes with failing tests before changing behavior. Run typecheck, lint, tests and build, address failures, and update `docs/PROGRESS.md` with the results and any outstanding verification.

Make one detailed Conventional Commit per phase with the subject `feat(phase-N): summary`, replacing `N` with the phase number. In the body, record the behavior delivered, the validation commands and their results, and remaining limits or unverified items.

After the checks pass, push that phase commit individually to the GitHub branch with a regular push. Verify that the remote branch ref points to the pushed commit and record the commit SHA in the phase report. Never force-push. Report the exact commands and results, unverified items, Windows tryout steps, and the next phase, then stop.
