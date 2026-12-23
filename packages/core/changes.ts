import { execFileSync } from "node:child_process";
import ts from "typescript";
import { createTwoFilesPatch } from "diff";
import { parse } from "./project.ts";
import { adapter, analyze } from "./analyze.ts";
import type { Files, Graph, SymbolNode } from "./types.ts";
import { git, revision, diff } from "./git.ts";
import { folder } from "./input.ts";
type Source = Graph & { files: Files };
export function rename(g: Source, id: number, name: string) {
  const item = g.nodes[id];
  if (
    !item ||
    item.kind === "file" ||
    item.kind === "route" ||
    !/^[$A-Z_a-z][$\w]*$/.test(name)
  )
    throw Error("Choose a named symbol and a valid identifier");
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    ts.LanguageVariant.Standard,
    name,
  );
  if (scanner.scan() !== ts.SyntaxKind.Identifier)
    throw Error("Reserved identifier");
  const { sources, host, options } = parse(g.files);
  const service = ts.createLanguageService({
    ...host,
    writeFile: undefined,
    useCaseSensitiveFileNames: () => true,
    getCompilationSettings: () => options,
    getScriptFileNames: () => [...sources.keys()],
    getScriptVersion: () => "1",
    getScriptSnapshot: (p) =>
      sources.has(p)
        ? ts.ScriptSnapshot.fromString(sources.get(p)!.text)
        : undefined,
  });
  const file = "/" + item.path;
  const src = sources.get(file)!;
  let position = -1;
  function visit(n: ts.Node) {
    if (position >= 0) return;
    if (
      ts.isIdentifier(n) &&
      n.text === item.name &&
      src.getLineAndCharacterOfPosition(n.getStart()).line + 1 === item.start &&
      "name" in n.parent &&
      n.parent.name === n
    )
      position = n.getStart();
    ts.forEachChild(n, visit);
  }
  visit(src);
  if (position < 0) throw Error("Cannot identify declaration");
  const locations =
    service.findRenameLocations(file, position, false, false, true) ?? [];
  service.dispose();
  if (!locations.length) throw Error("Rename is not supported here");
  const references: { path: string; line: number }[] = [];
  let patch = "";
  for (const p of new Set(locations.map((l) => l.fileName))) {
    const f = sources.get(p)!;
    let text = f.text;
    for (const loc of locations
      .filter((l) => l.fileName === p)
      .sort((a, b) => b.textSpan.start - a.textSpan.start)) {
      const { start, length } = loc.textSpan;
      references.push({
        path: p.slice(1),
        line: f.getLineAndCharacterOfPosition(start).line + 1,
      });
      text =
        text.slice(0, start) +
        (loc.prefixText ?? "") +
        name +
        (loc.suffixText ?? "") +
        text.slice(start + length);
    }
    patch += createTwoFilesPatch("a" + p, "b" + p, f.text, text);
  }
  return { patch, references };
}
export function assess(g: Source, patch: string, old: Source = g) {
  const changed = new Set<string>(),
    routes = new Set<string>(),
    exports = new Set<string>(),
    tests = new Set<string>();
  const callers = new Map<
    string,
    { path: string; name: string; depth: number }
  >();
  let uncertain = false,
    fan = 0;
  const label = (n: SymbolNode) => n.path + " · " + n.qualifiedName;
  function examine(source: Source, path: string, start: number, count: number) {
    if (!count) return;
    const hits = source.nodes.filter(
      (n) => n.path === path && n.start < start + count && n.end >= start,
    );
    const seeds = hits.filter((n) => n.kind !== "file" || hits.length === 1);
    const incoming = new Map<number, typeof source.edges>();
    for (const e of source.edges)
      if (e.type !== "contains") {
        if (!incoming.has(e.to)) incoming.set(e.to, []);
        incoming.get(e.to)!.push(e);
      }
    const seen = new Set(seeds.map((n) => n.id)),
      queue = seeds.map((n) => ({ n, depth: 0 }));
    for (const { n, depth } of queue) {
      const key = label(n);
      if (!depth) {
        changed.add(key);
        fan = Math.max(fan, incoming.get(n.id)?.length ?? 0);
      } else if ((callers.get(key)?.depth ?? Infinity) > depth)
        callers.set(key, { name: n.qualifiedName, path: n.path, depth });
      if (n.kind === "route") routes.add(key);
      if (/(^|\/)(__tests__|tests?)\/|\.(test|spec)\./.test(n.path))
        tests.add(n.path);
      const line = source.files.get(n.path)?.split("\n")[n.start - 1] ?? "";
      if (/\bexport\b|exports\./.test(line)) exports.add(key);
      for (const e of incoming.get(n.id) ?? []) {
        if (e.confidence !== "exact") uncertain = true;
        if (!seen.has(e.from)) {
          seen.add(e.from);
          queue.push({ n: source.nodes[e.from], depth: depth + 1 });
        }
      }
    }
  }
  for (const block of patch.split(/^diff --git /m)) {
    const path = block.match(/^\+\+\+ b\/(.+)$/m)?.[1],
      before = block.match(/^--- a\/(.+)$/m)?.[1];
    for (const h of block.matchAll(
      /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm,
    )) {
      if (before) examine(old, before, +h[1], Number(h[2] ?? 1));
      if (path) examine(g, path, +h[3], Number(h[4] ?? 1));
    }
    const moved = block.match(/^rename to (.+)$/m)?.[1];
    if (moved) examine(g, moved, 1, Infinity);
  }
  const reasons: string[] = [];
  let risk = 0;
  function add(points: number, text: string) {
    risk += points;
    reasons.push("+" + points + " " + text);
  }
  if (changed.size) {
    add(Math.min(40, fan * 5), "maximum direct fan-in " + fan);
    if (exports.size || routes.size) add(25, "public API or route");
    if (!tests.size) add(20, "no linked tests found");
    if (uncertain) add(15, "low-confidence relationships");
  }
  const rows = [...callers.values()].sort((a, b) => a.depth - b.depth);
  const section = (name: string, values: Iterable<string>) => [
    "",
    "## " + name,
    "",
    ...[...values].map((v) => "- " + v.replace(/[<>&@]/g, " ")),
  ];
  const markdown = [
    "# RepoMind change impact",
    "",
    "Heuristic risk " + risk + "/100",
    ...section("Reasons", reasons),
    ...section("Changed symbols", changed),
    ...section(
      "Affected callers",
      rows.map((r) => r.depth + " hops · " + r.path + " · " + r.name),
    ),
    ...section("Routes", routes),
    ...section("Exports", exports),
    ...section("Related tests", tests),
  ].join("\n");
  return {
    risk,
    reasons,
    markdown,
    changed: [...changed],
    callers: rows,
    routes: [...routes],
    exports: [...exports],
    tests: [...tests],
  };
}
function tree(root: string, ref: string) {
  const entries = git(
    root,
    ...(ref === "index"
      ? ["ls-files", "-s", "-z"]
      : ["ls-tree", "-rz", revision(root, ref)]),
  )
    .split("\0")
    .flatMap((row) => {
      const m = row.match(/^100\d+ (?:blob )?([a-f0-9]+)(?: 0)?\t(.+)$/);
      return m &&
        /\.[jt]sx?$|(?:tsconfig|jsconfig|package)\.json$/.test(m[2]) &&
        !/(^|\/)(node_modules|dist|build)\//.test(m[2])
        ? [{ sha: m[1], path: m[2] }]
        : [];
    });
  const files: Files = new Map();
  files.configs = new Map();
  const data = execFileSync("git", ["-C", root, "cat-file", "--batch"], {
    input: entries.map((e) => e.sha + "\n").join(""),
    maxBuffer: 32 * 1024 ** 2,
    timeout: 30000,
  });
  let pos = 0;
  for (const e of entries) {
    const end = data.indexOf(10, pos),
      size = Number(data.toString("ascii", pos, end).split(" ")[2]);
    if (!Number.isInteger(size)) throw Error("Cannot read Git object");
    const text = data.toString("utf8", end + 1, end + 1 + size);
    if (size <= 524288 && !text.includes("\0"))
      (e.path.endsWith(".json") ? files.configs : files).set(e.path, text);
    pos = end + 2 + size;
  }
  return files;
}
function source(files: Files): Source {
  if (!files.size)
    return {
      files,
      nodes: [],
      edges: [],
      calls: 0,
      unresolved: 0,
      warnings: [],
    };
  return { ...analyze(files, adapter), files };
}
export async function changes(root: string, base = "working", head = "HEAD") {
  if (/^pr\/\d+$/.test(base)) {
    const url = git(root, "remote", "get-url", "origin").match(
      /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?$/,
    );
    if (!url) throw Error("Expected a GitHub origin");
    const r = await fetch(
      "https://api.github.com/repos/" + url[1] + "/pulls/" + base.slice(3),
      {
        headers: process.env.GITHUB_TOKEN
          ? { Authorization: "Bearer " + process.env.GITHUB_TOKEN }
          : {},
      },
    );
    if (!r.ok) throw Error("GitHub PR unavailable");
    const pr = (await r.json()) as {
      base: { sha: string };
      head: { sha: string };
    };
    head = revision(root, pr.head.sha);
    base = git(root, "merge-base", revision(root, pr.base.sha), head);
  }
  const patch = diff(root, base, head);
  const before = tree(
    root,
    base === "working" ? "index" : base === "staged" ? "HEAD" : base,
  );
  const after =
    base === "working"
      ? await folder(root)
      : tree(root, base === "staged" ? "index" : head);
  return { ...assess(source(after), patch, source(before)), patch };
}
