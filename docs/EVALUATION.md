# Search evaluation

50 questions across three pinned repositories. A hit requires the expected path and symbol. MRR is truncated at 10. Mean query time excludes indexing. Vector uses normalized sparse token frequencies with cosine similarity, an offline baseline. Ollama was unavailable. Hybrid uses RRF, graph adds neighbors. No reranker enabled.

| Mode | Recall@5 | Recall@10 | MRR@10 | Mean ms |
| --- | --- | --- | --- | --- |
| bm25 | 0.580 | 0.740 | 0.399 | 4.584 |
| vector | 0.540 | 0.720 | 0.388 | 2.376 |
| hybrid | 0.580 | 0.760 | 0.380 | 7.554 |
| graph | 0.580 | 0.740 | 0.378 | 9.171 |

## Misses at 10

- bm25 / p-limit / Where does a completed job release its slot and let more queued work run? (index.js · next)
- vector / p-limit / Where does a completed job release its slot and let more queued work run? (index.js · next)
- hybrid / p-limit / Where does a completed job release its slot and let more queued work run? (index.js · next)
- bm25 / p-limit / How do I wrap one async function so all calls to it share the same concurrency cap? (index.js · limitFunction)
- graph / p-limit / How do I wrap one async function so all calls to it share the same concurrency cap? (index.js · limitFunction)
- bm25 / p-limit / Which helper introduces a delay chosen between a lower and an upper bound? (scripts/benchmarker.js · randomSleep)
- vector / p-limit / Which helper introduces a delay chosen between a lower and an upper bound? (scripts/benchmarker.js · randomSleep)
- hybrid / p-limit / Which helper introduces a delay chosen between a lower and an upper bound? (scripts/benchmarker.js · randomSleep)
- graph / p-limit / Which helper introduces a delay chosen between a lower and an upper bound? (scripts/benchmarker.js · randomSleep)
- vector / express / Which response helper handles JSON serialization and optional escaping of characters? (lib/response.js · stringify)
- vector / express / How are a quality weight and other semicolon-separated parameters extracted from an Accept header item? (lib/utils.js · acceptParams)
- hybrid / express / How are a quality weight and other semicolon-separated parameters extracted from an Accept header item? (lib/utils.js · acceptParams)
- graph / express / How are a quality weight and other semicolon-separated parameters extracted from an Accept header item? (lib/utils.js · acceptParams)
- graph / express / Which view lookup helper handles a failed filesystem stat? (lib/view.js · tryStat)
- bm25 / express / Where does the authentication example validate the login form credentials? (examples/auth/index.js · authenticate)
- vector / express / Where does the authentication example validate the login form credentials? (examples/auth/index.js · authenticate)
- hybrid / express / Where does the authentication example validate the login form credentials? (examples/auth/index.js · authenticate)
- bm25 / express / Which middleware checks for a logged-in session before serving the restricted page in the authentication example? (examples/auth/index.js · restrict)
- vector / express / Which middleware checks for a logged-in session before serving the restricted page in the authentication example? (examples/auth/index.js · restrict)
- hybrid / express / Which middleware checks for a logged-in session before serving the restricted page in the authentication example? (examples/auth/index.js · restrict)
- graph / express / Which middleware checks for a logged-in session before serving the restricted page in the authentication example? (examples/auth/index.js · restrict)
- bm25 / express / Which helper loads the format handlers from a module and returns a request handler that uses them? (examples/content-negotiation/index.js · format)
- bm25 / zod / Where is a number schema constructed with input coercion enabled? (packages/zod/src/v4/core/api.ts · _coercedNumber)
- vector / zod / Where is a number schema constructed with input coercion enabled? (packages/zod/src/v4/core/api.ts · _coercedNumber)
- hybrid / zod / Where is a number schema constructed with input coercion enabled? (packages/zod/src/v4/core/api.ts · _coercedNumber)
- graph / zod / Where is a number schema constructed with input coercion enabled? (packages/zod/src/v4/core/api.ts · _coercedNumber)
- graph / zod / Which schema factory uses a discriminator to choose between union options? (packages/zod/src/v4/core/api.ts · _discriminatedUnion)
- bm25 / zod / Which compiler helper generates code for testing the alternatives of a union? (packages/zod/src/v4/core/compile.ts · generateUnionCheck)
- vector / zod / Which compiler helper generates code for testing the alternatives of a union? (packages/zod/src/v4/core/compile.ts · generateUnionCheck)
- hybrid / zod / Which compiler helper generates code for testing the alternatives of a union? (packages/zod/src/v4/core/compile.ts · generateUnionCheck)
- graph / zod / Which compiler helper generates code for testing the alternatives of a union? (packages/zod/src/v4/core/compile.ts · generateUnionCheck)
- bm25 / zod / Where does the compiler emit validation for an allowed file MIME type? (packages/zod/src/v4/core/compile.ts · generateMimeTypeCheck)
- vector / zod / Where does the compiler emit validation for an allowed file MIME type? (packages/zod/src/v4/core/compile.ts · generateMimeTypeCheck)
- hybrid / zod / Where does the compiler emit validation for an allowed file MIME type? (packages/zod/src/v4/core/compile.ts · generateMimeTypeCheck)
- graph / zod / Where does the compiler emit validation for an allowed file MIME type? (packages/zod/src/v4/core/compile.ts · generateMimeTypeCheck)
- bm25 / zod / Which accessor lazily serializes a Zod error's issues and caches the resulting message? (packages/zod/src/v4/core/errors.ts · _getMessage)
- vector / zod / How does Zod group validation errors into form errors and a flat map of first-level fields? (packages/zod/src/v4/core/errors.ts · flattenError)
- hybrid / zod / How does Zod group validation errors into form errors and a flat map of first-level fields? (packages/zod/src/v4/core/errors.ts · flattenError)
- graph / zod / How does Zod group validation errors into form errors and a flat map of first-level fields? (packages/zod/src/v4/core/errors.ts · flattenError)
- bm25 / zod / Which error formatter builds a nested tree with properties and array items? (packages/zod/src/v4/core/errors.ts · treeifyError)
- hybrid / zod / Which error formatter builds a nested tree with properties and array items? (packages/zod/src/v4/core/errors.ts · treeifyError)
- vector / zod / Which core parsing entry point returns a success or failure result for asynchronous schema validation? (packages/zod/src/v4/core/parse.ts · _safeParseAsync)
- graph / zod / Which core parsing entry point returns a success or failure result for asynchronous schema validation? (packages/zod/src/v4/core/parse.ts · _safeParseAsync)
- bm25 / zod / Which numeric helper computes a remainder without the usual floating-point rounding problems? (packages/zod/src/v4/core/util.ts · floatSafeRemainder)
- vector / zod / Which numeric helper computes a remainder without the usual floating-point rounding problems? (packages/zod/src/v4/core/util.ts · floatSafeRemainder)
- hybrid / zod / Which numeric helper computes a remainder without the usual floating-point rounding problems? (packages/zod/src/v4/core/util.ts · floatSafeRemainder)
- graph / zod / Which numeric helper computes a remainder without the usual floating-point rounding problems? (packages/zod/src/v4/core/util.ts · floatSafeRemainder)
- vector / zod / How does Zod count Unicode code points for a string length check? (packages/zod/src/v4/core/util.ts · codePointLength)
- bm25 / zod / Which object schema helper extends a shape while retaining its existing checks? (packages/zod/src/v4/core/util.ts · safeExtend)
- vector / zod / Which object schema helper extends a shape while retaining its existing checks? (packages/zod/src/v4/core/util.ts · safeExtend)
- hybrid / zod / Which object schema helper extends a shape while retaining its existing checks? (packages/zod/src/v4/core/util.ts · safeExtend)
- graph / zod / Which object schema helper extends a shape while retaining its existing checks? (packages/zod/src/v4/core/util.ts · safeExtend)
