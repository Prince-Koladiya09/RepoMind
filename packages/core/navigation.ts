import ts from "typescript";
import type { Files, Graph } from "./types.ts";
import { parse } from "./project.ts";

export function languageService(files: Files) {
  const { sources, host, options } = parse(files);
  const service = ts.createLanguageService({
    ...host,
    writeFile: undefined,
    getCompilationSettings: () => options,
    getScriptFileNames: () => [...sources.keys()],
    getScriptVersion: () => "1",
    getScriptSnapshot: (p) =>
      sources.has(p)
        ? ts.ScriptSnapshot.fromString(sources.get(p)!.text)
        : undefined,
  });
  return { sources, service };
}
type Source = Graph & { files: Files };
const services = new WeakMap<Files, ReturnType<typeof languageService>>();
export function navigate(g: Source, id: number, line: number, column: number) {
  const node = g.nodes[id];
  if (!node) throw Error("Unknown symbol");
  const project = services.get(g.files) ?? languageService(g.files);
  services.set(g.files, project);
  const { sources, service } = project;
  const file = "/" + node.path,
    src = sources.get(file)!;
  const starts = src.getLineStarts();
  if (line < 1 || line > starts.length || column < 1)
    throw Error("Unknown source line");
  const position = starts[line - 1] + column - 1;
  if (position >= (starts[line] ?? src.text.length))
    throw Error("Unknown source column");
  const byPath = new Map(
    g.nodes.filter((n) => n.kind === "file").map((n) => [n.path, n.id]),
  );
  function locations(items: readonly ts.DocumentSpan[] | undefined) {
    const seen = new Set<string>();
    return (items ?? []).flatMap((item) => {
      const source = sources.get(item.fileName);
      const path = item.fileName.slice(1),
        node = byPath.get(path);
      const key = path + ":" + item.textSpan.start;
      if (!source || node === undefined || seen.has(key)) return [];
      seen.add(key);
      const at = source.getLineAndCharacterOfPosition(item.textSpan.start);
      return [{ path, node, line: at.line + 1, column: at.character + 1 }];
    });
  }
  return {
    definitions: locations(service.getDefinitionAtPosition(file, position)),
    references: locations(service.getReferencesAtPosition(file, position)),
  };
}
