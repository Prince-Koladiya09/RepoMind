import ts from "typescript";
import { posix as path } from "node:path";
import type { Files } from "./types.ts";
export function parse(files: Files) {
  const warnings = [...(files.warnings ?? [])];
  const contents = new Map(
    [...files, ...(files.configs ?? [])].map(([k, v]) => ["/" + k, v]),
  );
  const sources = new Map<string, ts.SourceFile>();
  const packages = new Map<string, string[]>();
  const configs = new Map<string, ts.CompilerOptions>();
  const defaults: ts.CompilerOptions = {
    allowJs: true,
    checkJs: true,
    noLib: true,
    noEmit: true,
    types: [],
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.Preserve,
  };
  const io = {
    fileExists: (p: string) => contents.has(p),
    readFile: (p: string) => contents.get(p),
    readDirectory: () => [],
    useCaseSensitiveFileNames: true,
  };
  for (const [p, text] of contents) {
    if (p.endsWith("/package.json")) {
      try {
        const pkg = JSON.parse(text);
        if (typeof pkg.name === "string")
          packages.set(
            pkg.name,
            [
              pkg.source,
              pkg.exports?.["."]?.import,
              pkg.exports?.["."],
              pkg.module,
              pkg.main,
              "src/index",
              "index",
            ]
              .filter((x) => typeof x === "string")
              .map((x) => path.resolve(path.dirname(p), x)),
          );
      } catch {
        warnings.push(p + ": invalid package metadata");
      }
    }
    if (!/\.[jt]sx?$/i.test(p)) continue;
    const source =
      files.reuse?.get(p) ??
      ts.createSourceFile(p, text, ts.ScriptTarget.ESNext, true);
    const errors = (
      source as ts.SourceFile & { parseDiagnostics: ts.Diagnostic[] }
    ).parseDiagnostics;
    if (errors.length) {
      warnings.push(
        p.slice(1) +
          ": skipped syntax error: " +
          ts.flattenDiagnosticMessageText(errors[0].messageText, " "),
      );
      continue;
    }
    sources.set(p, source);
  }
  for (const [p, text] of contents)
    if (/\/(ts|js)config.json$/.test(p)) {
      const dir = path.dirname(p);
      const raw = ts.parseConfigFileTextToJson(p, text);
      const parsed = ts.parseJsonConfigFileContent(
        raw.config ?? {},
        io,
        dir,
        {},
        p,
      );
      for (const d of [raw.error, ...parsed.errors])
        if (d && d.code !== 18003)
          warnings.push(
            p + ": " + ts.flattenDiagnosticMessageText(d.messageText, " "),
          );
      if (!configs.has(dir) || p.endsWith("/tsconfig.json"))
        configs.set(dir, { ...defaults, ...parsed.options });
    }
  if (!sources.size)
    throw Error(
      warnings.join("\n") ||
        "No supported JavaScript or TypeScript source found",
    );
  function resolve(name: string, from: string) {
    let dir = path.dirname(from);
    while (dir !== "/" && !configs.has(dir)) dir = path.dirname(dir);
    const options = configs.get(dir) ?? defaults;
    const candidates = [name, ...(packages.get(name) ?? [])];
    for (const [pkg, paths] of packages)
      if (name.startsWith(pkg + "/"))
        for (const p of paths)
          candidates.push(
            path.join(path.dirname(p), name.slice(pkg.length + 1)),
          );
    for (const key of candidates) {
      const target = ts.resolveModuleName(
        key,
        from,
        options,
        io,
      ).resolvedModule;
      if (target && sources.has(target.resolvedFileName)) return target;
    }
  }
  const host: ts.CompilerHost = {
    ...io,
    getSourceFile: (p) => sources.get(p),
    getDefaultLibFileName: () => "",
    getCurrentDirectory: () => "/",
    getCanonicalFileName: (p) => p,
    getNewLine: () => "\n",
    useCaseSensitiveFileNames: () => true,
    writeFile() {},
    resolveModuleNames: (names, from) => names.map((n) => resolve(n, from)),
  };
  const program = ts.createProgram([...sources.keys()], defaults, host);
  return {
    host,
    options: defaults,
    sources,
    checker: program.getTypeChecker(),
    resolve,
    warnings,
  };
}
