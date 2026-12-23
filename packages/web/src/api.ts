export interface Scan {
  id: number;
  name: string;
  revision: string;
  created: string;
  root?: string;
  sha?: string;
  branch?: string;
}

export interface Commit {
  sha: string;
  date: string;
  subject: string;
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

export interface ConversationTurn {
  question: string;
  answer: string;
  snapshot: number;
}

export interface Change {
  id?: number;
  name: string;
  path: string;
  state: string;
}

export interface ChangeReport {
  markdown: string;
  risk: number;
  reasons: string[];
  changed: string[];
  callers: { name: string; depth: number; path: string }[];
  routes: string[];
  exports: string[];
  tests: string[];
}

export interface RenameReport {
  patch: string;
  references: { path: string; line: number }[];
}

export interface InsightsReport {
  clusters: string[][];
  central: { id: number; score: number }[];
  cycles: string[][];
  entries: number[];
  possibleDead: number[];
  flows: number[][];
  markdown: string;
}

export function downloadText(text: string, filename: string, type: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

async function request(
  action: string,
  params: Record<string, string | number> = {},
  options: RequestInit = {},
): Promise<Response> {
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
  return response;
}

export async function api<T>(
  action: string,
  params?: Record<string, string | number>,
  options?: RequestInit,
): Promise<T> {
  return (await (await request(action, params, options)).json()) as T;
}

type ChatEvent = { delta: string } | { done: Answer } | { error: string };

export async function streamChat(
  id: number,
  q: string,
  onDelta: (delta: string) => void,
  signal: AbortSignal,
): Promise<Answer> {
  const response = await request("chat", { id, q }, { method: "POST", signal });
  if (!response.body) throw new Error("Chat returned no response.");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      pending += value ?? "";
      const lines = pending.split("\n");
      pending = done ? "" : (lines.pop() ?? "");
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line) as ChatEvent;
        if ("error" in event) throw new Error(event.error);
        if ("done" in event) return event.done;
        onDelta(event.delta);
      }
      if (done) throw new Error("Chat ended before the answer was complete.");
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
