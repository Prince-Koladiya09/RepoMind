# Phase 2 edge review

RepoMind indexed pinned ZIP archives of three public repositories through the core indexer. The review compared each emitted evidence line and target declaration against source at the pinned commit. The sample includes the first ten emitted edges from p-limit, the first ten with source paths under `examples/` from Express, and the first ten call edges from Zod. The selection gives a spot check of emitted edges. It provides no estimate of overall precision or missing edges.

| Repository and pinned commit | Indexed files | Nodes | Edges |
| --- | ---: | ---: | ---: |
| [sindresorhus/p-limit at `a8a6fbec4e0e866d6d779b10889bb4f5567e70eb`](https://github.com/sindresorhus/p-limit/tree/a8a6fbec4e0e866d6d779b10889bb4f5567e70eb) | 5 | 52 | 207 |
| [expressjs/express at `43fca52d28a422c8be48fd489cbd4f2d6152bab6`](https://github.com/expressjs/express/tree/43fca52d28a422c8be48fd489cbd4f2d6152bab6) | 142 | 571 | 1,545 |
| [colinhacks/zod at `a68a1aee7b3b4c189bac19680dd6f0a1ac9e9e9f`](https://github.com/colinhacks/zod/tree/a68a1aee7b3b4c189bac19680dd6f0a1ac9e9e9f) | 517 | 5,265 | 21,411 |

All 30 sampled targets were plausible static resolutions. The review found three limitations.

- In p-limit, chained calls at `benchmark.js:17` and `benchmark.js:44` record the start of the chain, so the method token can appear on a later line.
- In Express, the `restrict` middleware reference at `examples/auth/index.js:88` is attributed to the enclosing file. The inline login handler's `authenticate` call is attributed to its route.
- In Zod, the two `run` call edges target the abstract declaration at `packages/bench/metabench.ts:66`. The runtime implementation remains unresolved in those edges.

### p-limit

| Evidence | Origin symbol | Edge | Target |
| --- | --- | --- | --- |
| `benchmark.js:8` | `benchmark.js` | `imports` | `scripts/benchmarker.js:1` `benchmarker.js` |
| `benchmark.js:13` | `benchmark.js` | `imports` | `index.js:1` `index.js` |
| `benchmark.js:15` | `benchmark.js` | `constructs` | `scripts/benchmarker.js:13` `Benchmarker` |
| `benchmark.js:17` | `benchmark.js` | `calls` | `scripts/benchmarker.js:122` `scenarios` |
| `benchmark.js:17` | `benchmark.js` | `calls` | `scripts/benchmarker.js:40` `suite` |
| `benchmark.js:27` | `simulateApiCall` | `calls` | `scripts/benchmarker.js:206` `randomSleep` |
| `benchmark.js:37` | `benchmark.js` | `calls` | `index.js:3` `pLimit` |
| `benchmark.js:39` | `benchmark.js` | `calls` | `index.js:66` `generator` |
| `benchmark.js:39` | `benchmark.js` | `calls` | `benchmark.js:25` `simulateApiCall` |
| `benchmark.js:44` | `benchmark.js` | `calls` | `scripts/benchmarker.js:122` `scenarios` |

### Express

| Evidence | Origin symbol | Edge | Target |
| --- | --- | --- | --- |
| `examples/auth/index.js:12` | `index.js` | `calls` | `lib/express.js:36` `createApplication` |
| `examples/auth/index.js:88` | `index.js` | `references` | `examples/auth/index.js:75` `restrict` |
| `examples/auth/index.js:106` | `POST /login` | `calls` | `examples/auth/index.js:60` `authenticate` |
| `examples/content-negotiation/index.js:4` | `index.js` | `calls` | `lib/express.js:36` `createApplication` |
| `examples/content-negotiation/index.js:40` | `index.js` | `calls` | `examples/content-negotiation/index.js:33` `format` |
| `examples/cookie-sessions/index.js:10` | `index.js` | `calls` | `lib/express.js:36` `createApplication` |
| `examples/cookies/index.js:8` | `index.js` | `calls` | `lib/express.js:36` `createApplication` |
| `examples/downloads/index.js:10` | `index.js` | `calls` | `lib/express.js:36` `createApplication` |
| `examples/ejs/index.js:10` | `index.js` | `calls` | `lib/express.js:36` `createApplication` |
| `examples/error-pages/index.js:9` | `index.js` | `calls` | `lib/express.js:36` `createApplication` |

### Zod

| Evidence | Origin symbol | Edge | Target |
| --- | --- | --- | --- |
| `packages/bench/array.ts:4` | `array.ts` | `calls` | `packages/bench/benchUtil.ts:8` `makeSchema` |
| `packages/bench/array.ts:5` | `array.ts` | `calls` | `packages/bench/benchUtil.ts:29` `makeData` |
| `packages/bench/array.ts:5` | `array.ts` | `calls` | `packages/bench/benchUtil.ts:16` `randomString` |
| `packages/bench/array.ts:11` | `array.ts` | `calls` | `packages/bench/metabench.ts:14` `metabench` |
| `packages/bench/array.ts:20` | `array.ts` | `calls` | `packages/bench/metabench.ts:66` `run` |
| `packages/bench/bench-invalid.ts:53` | `safeParse` | `calls` | `packages/bench/bench-invalid.ts:27` `_run` |
| `packages/bench/bench-invalid.ts:75` | `bench-invalid.ts` | `calls` | `packages/bench/metabench.ts:66` `run` |
| `packages/bench/bench-invalid.ts:75` | `bench-invalid.ts` | `calls` | `packages/bench/metabench.ts:14` `metabench` |
| `packages/bench/bench-invalid.ts:78` | `"=== INVALID"` | `calls` | `packages/bench/bench-invalid.ts:27` `_run` |
| `packages/bench/bench-invalid.ts:85` | `"instanceof $ZodError"` | `calls` | `packages/bench/bench-invalid.ts:27` `_run` |
