import tseslint from "typescript-eslint"
export default [
 {ignores:["**/dist/**","test/fixtures/**"]},
 ...tseslint.configs.recommended,
 {rules:{"@typescript-eslint/no-unused-vars":["error",{argsIgnorePattern:"^_"}]}}
]
