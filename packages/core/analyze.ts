import type { Files, SymbolNode, Edge, LanguageAdapter } from "./types.ts";
import ts from "typescript";
import { createHash } from "node:crypto";
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
import { parse } from "./project.ts";
import { route, request } from "./routes.ts";
type Parsed = ReturnType<typeof parse>;
const line = (n: ts.Node) =>
  n.getSourceFile().getLineAndCharacterOfPosition(n.getStart()).line + 1;
function extractSymbols({ sources, warnings }: Parsed) {
  const nodes: SymbolNode[] = [],
    edges: Edge[] = [],
    refs = new Map<ts.Node | undefined, SymbolNode>(),
    roots = new Map<string, SymbolNode>(),
    routes = new Map<SymbolNode, ts.Node | undefined>(),
    duplicates = new Map<string, number>();
  function add(n: ts.Node, name: string, kind: string, parent?: SymbolNode) {
    const file = n.getSourceFile(),
      path = file.fileName.slice(1);
    const segments = [name];
    for (let x = n.parent; x && x !== file && !refs.has(x); x = x.parent)
      if (ts.isVariableDeclaration(x) || ts.isPropertyAssignment(x))
        segments.unshift(x.name.getText());
    if (parent && parent.kind !== "file")
      segments.unshift(parent.qualifiedName);
    const qualifiedName = segments.join(".");
    const fn =
      ts.isVariableDeclaration(n) ||
      ts.isPropertyDeclaration(n) ||
      ts.isPropertyAssignment(n)
        ? n.initializer
        : n;
    const signature =
      fn && ts.isFunctionLike(fn)
        ? fn.parameters.map((p) => p.getText()).join(",") +
          ":" +
          (fn.type?.getText() ?? "")
        : "";
    const key = JSON.stringify([path, qualifiedName, kind, signature]);
    const count = duplicates.get(key) ?? 0;
    duplicates.set(key, count + 1);
    const item: SymbolNode = {
      stableId: hash(key + count),
      qualifiedName,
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
    if (kind !== "route") refs.set(n, item);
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
    function visit(n: ts.Node, parent: SymbolNode) {
      let next = parent;
      const match = route(n, path);
      if (match) {
        const r = add(n, match.name, "route", parent);
        const h = match.handler;
        if (
          h &&
          (ts.isFunctionExpression(h) ||
            ts.isArrowFunction(h) ||
            ts.isMethodDeclaration(h))
        ) {
          refs.set(h, r);
          routes.set(r, undefined);
        } else routes.set(r, h);
      }
      if (refs.get(n)?.kind === "route") next = refs.get(n)!;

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
                          ts.isPropertyDeclaration(n) ||
                          ts.isPropertyAssignment(n)) &&
                        n.initializer &&
                        (ts.isArrowFunction(n.initializer) ||
                          ts.isFunctionExpression(n.initializer))
                      ? "function"
                      : null;
      if (
        kind &&
        next.kind !== "route" &&
        !(ts.isPropertyAssignment(n) && refs.has(n.initializer))
      ) {
        next = add(
          n,
          (n as ts.NamedDeclaration).name?.getText() ||
            (kind === "constructor" ? "constructor" : "default"),
          kind,
          parent,
        );
        if (
          "initializer" in n &&
          (ts.isVariableDeclaration(n) ||
            ts.isPropertyDeclaration(n) ||
            ts.isPropertyAssignment(n)) &&
          n.initializer
        )
          refs.set(n.initializer, next);
      }
      ts.forEachChild(n, (x) => visit(x, next));
    }
    visit(file, root);
  }
  return { nodes, edges, refs, roots, warnings, routes };
}
function resolveReferences(
  { sources, checker, resolve }: Parsed,
  {
    nodes,
    edges,
    refs,
    roots,
    warnings,
    routes,
  }: ReturnType<typeof extractSymbols>,
  cache?: Incremental,
) {
  let calls = 0,
    unresolved = 0;
  function symbol(n: ts.Node) {
    const s = checker.getSymbolAtLocation(n);
    return s && s.flags & ts.SymbolFlags.Alias
      ? checker.getAliasedSymbol(s)
      : s;
  }
  function target(n: ts.Node) {
    return (
      refs.get(n) ??
      symbol(n)
        ?.declarations?.map((d) => refs.get(d))
        .find(Boolean)
    );
  }
  function connect(
    from: SymbolNode,
    to: SymbolNode | undefined,
    n: ts.Node,
    type: string,
    confidence: Edge["confidence"] = "exact",
  ) {
    if (to)
      edges.push({ from: from.id, to: to.id, line: line(n), type, confidence });
  }
  const implementations = new Map<ts.Symbol, ts.Type[]>();
  for (const [decl, item] of refs) {
    if (!decl || !ts.isClassDeclaration(decl)) continue;
    const cls = checker.getTypeAtLocation(decl);
    for (const clause of decl.heritageClauses ?? [])
      for (const base of clause.types) {
        const impl = clause.token === ts.SyntaxKind.ImplementsKeyword;
        connect(
          item,
          target(base.expression),
          base,
          impl ? "implements" : "extends",
        );
        const type = checker.getTypeAtLocation(base);
        if (impl && type.symbol)
          implementations.set(type.symbol, [
            ...(implementations.get(type.symbol) ?? []),
            cls,
          ]);
        if (!impl)
          for (const member of decl.members)
            if (member.name && refs.has(member)) {
              const inherited = type.getProperty(member.name.getText());
              connect(
                refs.get(member)!,
                refs.get(inherited?.valueDeclaration),
                member,
                "overrides",
              );
            }
      }
  }
  for (const [r, h] of routes)
    if (h) connect(r, target(h), h, "calls", "inferred");
  const ids = new Map(nodes.map((n) => [n.stableId, n.id]));
  for (const [path, file] of sources) {
    const previous = cache?.saved.get(path);
    if (previous && !cache?.dirty.has(path)) {
      for (const e of previous.edges)
        edges.push({
          ...e,
          from: ids.get(previous.nodes[e.from].stableId)!,
          to: ids.get(previous.nodes[e.to].stableId)!,
        });
      calls += previous.calls;
      unresolved += previous.unresolved;
      continue;
    }
    const start = edges.length,
      oldCalls = calls,
      oldMissing = unresolved;
    function visit(n: ts.Node, owner: SymbolNode) {
      owner = refs.get(n) ?? owner;
      if (
        (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) &&
        n.moduleSpecifier &&
        ts.isStringLiteral(n.moduleSpecifier)
      ) {
        connect(
          owner,
          roots.get(
            resolve(n.moduleSpecifier.text, path)?.resolvedFileName ?? "",
          ),
          n,
          ts.isExportDeclaration(n) ? "re-exports" : "imports",
        );
      }
      if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n))
        connect(owner, target(n.tagName), n, "renders");
      if (ts.isTypeReferenceNode(n))
        connect(owner, target(n.typeName), n, "uses-type");
      if (ts.isCallExpression(n) || ts.isNewExpression(n)) {
        calls++;
        const before = edges.length;
        const expr = n.expression;
        const resolved = checker.getResolvedSignature(n)?.declaration;
        if (ts.isNewExpression(n))
          connect(
            owner,
            target(expr) ?? (resolved && refs.get(resolved.parent)),
            n,
            "constructs",
          );
        else {
          connect(owner, refs.get(resolved) ?? target(expr), n, "calls");
          if (ts.isPropertyAccessExpression(expr)) {
            const receiver = checker.getTypeAtLocation(expr.expression);
            for (const impl of implementations.get(receiver.symbol) ?? [])
              connect(
                owner,
                refs.get(impl.getProperty(expr.name.text)?.valueDeclaration),
                n,
                "calls",
                "possible",
              );
          }
          const req = request(n);
          if (req)
            for (const [r] of routes)
              if (
                r.name === req.method + " " + req.path ||
                r.name === "ALL " + req.path
              )
                connect(owner, r, n, "calls", "inferred");
        }
        if (before === edges.length) unresolved++;
        for (const arg of n.arguments ?? [])
          if (ts.isIdentifier(arg) || ts.isPropertyAccessExpression(arg)) {
            const cb = target(arg);
            if (cb && ["method", "function"].includes(cb.kind))
              connect(owner, cb, arg, "references");
          }
      }
      ts.forEachChild(n, (x) => visit(x, owner));
    }
    visit(file, roots.get(path)!);
    if (cache) {
      cache.resolved++;
      cache.saved.set(path, {
        nodes,
        edges: edges.slice(start),
        calls: calls - oldCalls,
        unresolved: unresolved - oldMissing,
      });
    }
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
export class Incremental {
  saved = new Map<
    string,
    { nodes: SymbolNode[]; edges: Edge[]; calls: number; unresolved: number }
  >();
  dirty = new Set<string>();
  parsed = 0;
  resolved = 0;
  private previous?: Parsed;
  private config = "";
  run(files: Files) {
    const old = this.previous;
    const config = JSON.stringify([...(files.configs ?? [])]);
    const reuse = new Map<string, ts.SourceFile>();
    this.dirty.clear();
    for (const [p, s] of files) {
      const existing = old?.sources.get("/" + p);
      if (existing?.text === s) reuse.set("/" + p, existing);
      else this.dirty.add("/" + p);
    }
    this.parsed = files.size - reuse.size;
    this.resolved = 0;
    const project = parse(
      Object.assign(new Map(files), {
        reuse,
        configs: files.configs,
        warnings: files.warnings,
      }),
    );
    // File set, global bindings and framework registrations can change resolution anywhere.
    if (
      !old ||
      config !== this.config ||
      old.sources.size !== project.sources.size ||
      [...project.sources].some(
        ([p, f]) =>
          !old.sources.has(p) ||
          !ts.isExternalModule(f) ||
          /\b(implements|declare|fetch|route)\b/.test(f.text) ||
          /\b(implements|declare|fetch|route)\b/.test(old.sources.get(p)!.text),
      )
    ) {
      this.saved.clear();
    } else {
      const dependents = new Map<string, Set<string>>();
      for (const [p, v] of this.saved)
        for (const e of v.edges) {
          const target = "/" + v.nodes[e.to].path;
          if (!dependents.has(target)) dependents.set(target, new Set());
          dependents.get(target)!.add(p);
        }
      for (const p of this.dirty)
        for (const dep of dependents.get(p) ?? []) this.dirty.add(dep);
    }
    this.previous = project;
    this.config = config;
    const graph = resolveReferences(project, extractSymbols(project), this);
    // Rebase references so old graphs can be collected after each edit.
    const ids = new Map(graph.nodes.map((n) => [n.stableId, n.id]));
    for (const value of this.saved.values())
      if (value.nodes !== graph.nodes) {
        value.edges = value.edges.map((e) => ({
          ...e,
          from: ids.get(value.nodes[e.from].stableId)!,
          to: ids.get(value.nodes[e.to].stableId)!,
        }));
        value.nodes = graph.nodes;
      }
    return graph;
  }
}
