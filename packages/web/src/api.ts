export interface Scan {
  id: number;
  name: string;
  revision: string;
  created: string;
}

export interface SymbolNode {
  id: number;
  stableId: string;
  name: string;
  qualifiedName: string;
  path: string;
  kind: string;
  start: number;
  end: number;
}

export interface Overview {
  nodes: SymbolNode[];
  warnings: string[];
  calls: number;
  unresolved: number;
  model?: string;
  edges: number;
  files: number;
}

export interface Job {
  status?: string;
  id?: number;
  error?: string;
}

export interface Edge {
  from: number;
  to: number;
  type: string;
  line: number;
  confidence: "exact" | "inferred" | "possible";
}

export interface ImpactPath {
  id: number;
  via: Edge[];
}

export interface Evidence {
  id: number;
  start: number;
  end: number;
  reason: string;
}

export interface Answer {
  answer: string;
  warning?: string;
  results: Evidence[];
}

export interface Change {
  id?: number;
  name: string;
  path: string;
  state: string;
}

export async function api<T>(
  action: string,
  params: Record<string, string | number> = {},
  options: RequestInit = {},
): Promise<T> {
  const query = new URLSearchParams(
    Object.entries(params).map(([key, value]) => [key, String(value)]),
  );
  const response = await fetch(`/${action}?${query}`, {
    ...options,
    headers: { "X-RepoMind": "1" },
  });
  if (!response.ok) {
    const data: { error?: string } = await response.json();
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return (await response.json()) as T;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
