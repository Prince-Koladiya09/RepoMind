export type Files = Map<string, string> & {
  warnings?: string[];
  configs?: Map<string, string>;
  reuse?: Map<string, import("typescript").SourceFile>;
};
export interface SymbolNode {
  id: number;
  name: string;
  stableId: string;
  qualifiedName: string;
  path: string;
  kind: string;
  start: number;
  end: number;
  parent?: number;
  digest: string;
}
export interface Edge {
  from: number;
  to: number;
  type: string;
  line: number;
  confidence: "exact" | "inferred" | "possible";
}
export interface Graph {
  nodes: SymbolNode[];
  edges: Edge[];
  warnings: string[];
  calls: number;
  unresolved: number;
}
export interface Chunk {
  id: number;
  start: number;
  end: number;
  text: string;
}
export interface Snapshot extends Graph {
  files: Files;
  chunks: Chunk[];
  vectors: number[][];
  model: string;
  modelDigest: string;
  links?: { incoming: Edge[][]; outgoing: Edge[][] };
  keyword: (terms: string[]) => number[];
}
export interface LanguageAdapter<Program, Symbols> {
  discover(path: string): boolean;
  parse(files: Files): Program;
  extractSymbols(program: Program): Symbols;
  resolveReferences(program: Program, symbols: Symbols): Graph;
}
export type Input = {
  name: string;
  full?: boolean;
  root?: string;
  data?: Uint8Array;
  repo?: string;
};
export type Progress = (message: string) => void;
