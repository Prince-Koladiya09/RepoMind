import type { Files, SymbolNode, Edge, LanguageAdapter } from "./types.ts";
import ts from "typescript";
import { createHash } from "node:crypto";
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
function parse(files: Files) {
  if (!files.size)
    throw Error("No supported JavaScript or TypeScript source found");
  const options = {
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
  // A virtual compiler host keeps resolution inside this snapshot.
  const sources = new Map(
    [...files].map(([p, s]) => [
      "/" + p,
      ts.createSourceFile("/" + p, s, options.target, true),
    ]),
  );
  const host: ts.CompilerHost = {
    getSourceFile: (p) => sources.get(p),
    fileExists: (p) => sources.has(p),
    readFile: (p) => sources.get(p)?.text,
    getDefaultLibFileName: () => "",
    getCurrentDirectory: () => "/",
    getCanonicalFileName: (p) => p,
    getNewLine: () => "\n",
    useCaseSensitiveFileNames: () => true,
    writeFile() {},
  };
  const program = ts.createProgram([...sources.keys()], options, host);
  const checker = program.getTypeChecker();
  return { sources, checker, options, host, program };
}
type Parsed = ReturnType<typeof parse>;
const line = (n: ts.Node) =>
  n.getSourceFile().getLineAndCharacterOfPosition(n.getStart()).line + 1;
function extractSymbols({ sources, program }: Parsed) {
  const nodes: SymbolNode[] = [],
    edges: Edge[] = [],
    refs = new Map<ts.Node | undefined, SymbolNode>(),
    roots = new Map<string, SymbolNode>(),
    warnings: string[] = [];
  function add(n: ts.Node, name: string, kind: string, parent?: SymbolNode) {
    const file = n.getSourceFile(),
      path = file.fileName.slice(1);
    const item = {
      id: nodes.length,
      path,
      name,
      kind,
      start: line(n),
      end: file.getLineAndCharacterOfPosition(n.end).line + 1,
      digest: hash(n.getText()),
      parent: parent?.id,
    };
    if (nodes.length > 80000) throw Error("Symbol limit reached");
    nodes.push(item);
    refs.set(n, item);
    if (parent)
      edges.push({
        from: parent.id,
        to: item.id,
        confidence: "exact",
        type: "contains",
        line: item.start,
      });
    return item;
  }
  for (const [path, file] of sources) {
    const root = add(file, path.split("/").pop()!, "file");
    root.start = 1;
    roots.set(path, root);
    for (const d of program.getSyntacticDiagnostics(file))
      warnings.push(
        path.slice(1) +
          " " +
          ts.flattenDiagnosticMessageText(d.messageText, " "),
      );
    function visit(n: ts.Node, parent: SymbolNode) {
      let next = parent;
      const kind = ts.isFunctionDeclaration(n)
        ? "function"
        : ts.isClassDeclaration(n)
          ? "class"
          : ts.isMethodDeclaration(n)
            ? "method"
            : ts.isInterfaceDeclaration(n)
              ? "interface"
              : ts.isTypeAliasDeclaration(n)
                ? "type"
                : ts.isConstructorDeclaration(n)
                  ? "constructor"
                  : ts.isEnumDeclaration(n)
                    ? "enum"
                    : (ts.isVariableDeclaration(n) ||
                          ts.isPropertyDeclaration(n)) &&
                        n.initializer &&
                        (ts.isArrowFunction(n.initializer) ||
                          ts.isFunctionExpression(n.initializer))
                      ? "function"
                      : null;
      if (kind) {
        next = add(
          n,
          (n as ts.NamedDeclaration).name?.getText() ||
            (kind === "constructor" ? "constructor" : "default"),
          kind,
          parent,
        );
        if (
          "initializer" in n &&
          (ts.isVariableDeclaration(n) || ts.isPropertyDeclaration(n)) &&
          n.initializer
        )
          refs.set(n.initializer, next);
      }
      ts.forEachChild(n, (x) => visit(x, next));
    }
    visit(file, root);
  }
  return { nodes, edges, refs, roots, warnings };
}
function resolveReferences(
  { sources, checker, host, options }: Parsed,
  { nodes, edges, refs, roots, warnings }: ReturnType<typeof extractSymbols>,
) {
  let unresolved = 0,
    calls = 0;
  for (const [path, file] of sources) {
    const root = roots.get(path)!;
    function visit(n: ts.Node, owner: SymbolNode) {
      owner = refs.get(n) || owner;
      function link(target: SymbolNode | undefined, type: string) {
        if (target)
          edges.push({
            confidence: "exact",
            from: owner.id,
            to: target.id,
            type,
            line: line(n),
          });
      }
      if (
        (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) &&
        n.moduleSpecifier &&
        ts.isStringLiteral(n.moduleSpecifier)
      ) {
        const p = ts.resolveModuleName(
          n.moduleSpecifier.text,
          path,
          options,
          host,
        ).resolvedModule?.resolvedFileName;
        link(roots.get(p ?? ""), "imports");
      }
      if (ts.isCallExpression(n) || ts.isNewExpression(n)) {
        calls++;
        const target = refs.get(checker.getResolvedSignature(n)?.declaration);
        if (target)
          link(target, ts.isNewExpression(n) ? "constructs" : "calls");
        else unresolved++;
      }
      if (ts.isTypeReferenceNode(n)) {
        let sym = checker.getSymbolAtLocation(n.typeName);
        if (sym && sym.flags & ts.SymbolFlags.Alias)
          sym = checker.getAliasedSymbol(sym);
        link(refs.get(sym?.declarations?.[0]), "uses type");
      }
      ts.forEachChild(n, (x) => visit(x, owner));
    }
    visit(file, root);
  }
  return { nodes, edges, warnings, calls, unresolved };
}

export const adapter: LanguageAdapter<
  Parsed,
  ReturnType<typeof extractSymbols>
> = {
  discover: (path) => /\.[jt]sx?$/i.test(path),
  parse,
  extractSymbols,
  resolveReferences,
};
export function analyze<P, S>(files: Files, language: LanguageAdapter<P, S>) {
  const program = language.parse(files);
  return language.resolveReferences(program, language.extractSymbols(program));
}
