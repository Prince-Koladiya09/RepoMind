import {
  Fragment,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import {
  api,
  downloadText,
  errorMessage,
  type Answer,
  type Change,
  type Edge,
  type Evidence,
  type ImpactPath,
  type Job,
  type Overview,
  type Scan,
} from "./api.js";
import Chat from "./Chat.js";
import GitChanges from "./GitChanges.js";
import Insights from "./Insights.js";
import RenamePreview from "./RenamePreview.js";
import type { SourceSelection } from "./Reader.js";
import "./style.css";

const Reader = lazy(() => import("./Reader.js"));
const DependencyMap = lazy(() => import("./DependencyMap.js"));

interface RepositoryState {
  legacy?: string;
  scans: Scan[];
  chat: string;
  job: Job;
}

const scanLabel = (scan: Scan) =>
  `${scan.name} · ${scan.revision.slice(0, 8)} #${scan.id}`;
const tabs = {
  ask: "Ask",
  chat: "Chat",
  impact: "Dependencies",
  diff: "Changes",
  insights: "Insights",
  info: "Index",
};
type Tab = keyof typeof tabs;

function App() {
  const [state, setState] = useState<RepositoryState>();
  const [selected, setSelected] = useState<number>();
  const [error, setError] = useState("");
  const [importing, setImporting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const zip = useRef<HTMLInputElement>(null);
  const lastJob = useRef<Job>(null);
  const current =
    state?.scans.find((scan) => scan.id === selected) ?? state?.scans[0];
  const job = state?.job;

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await api<RepositoryState>(
          "state",
          {},
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        if (
          response.job.id &&
          response.job.id !== lastJob.current?.id &&
          lastJob.current
        ) {
          setSelected(response.job.id);
        }
        lastJob.current = response.job;
        setState(response);
      } catch (cause) {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      } finally {
        if (!controller.signal.aborted)
          timer = setTimeout(() => void poll(), 500);
      }
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);

  async function start(
    action: string,
    params: Record<string, string>,
    body?: File,
  ) {
    setError("");
    setImporting(true);
    try {
      const next = await api<Job>(action, params, {
        method: "POST",
        body: body?.type ? body : body?.slice(0, body.size, "application/zip"),
      });
      setState((previous) => previous && { ...previous, job: next });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setImporting(false);
    }
  }

  function importFolder() {
    const root = prompt("Path to a local repository folder")?.trim();
    if (root) void start("folder", { root });
  }

  function importGitHub() {
    const repo = prompt("Public GitHub project (owner/repository)")
      ?.trim()
      .replace(/^https:\/\/github\.com\//, "")
      .replace(/\/$/, "")
      .replace(/\.git$/, "");
    if (repo) void start("github", { repo });
  }

  async function cancel() {
    setCancelling(true);
    try {
      await api("cancel", {}, { method: "POST" });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setCancelling(false);
    }
  }

  async function remove(scan: Scan) {
    if (!confirm("Delete this local snapshot and its source?")) return;
    try {
      await api("delete", { id: scan.id }, { method: "POST" });
      setState(
        (previous) =>
          previous && {
            ...previous,
            scans: previous.scans.filter(
              (candidate) => candidate.id !== scan.id,
            ),
          },
      );
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  const [overview, setOverview] = useState<{ id: number; data: Overview }>();
  const id = current?.id;
  useEffect(() => {
    if (id === undefined) return;
    const controller = new AbortController();
    void api<Overview>("overview", { id }, { signal: controller.signal })
      .then((data) => setOverview({ id, data }))
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      });
    return () => controller.abort();
  }, [id]);
  const graph = overview?.id === id ? overview?.data : undefined;
  const busy = importing || Boolean(job?.status);
  return (
    <>
      <header>
        <strong>RepoMind</strong>
        {current && (
          <select
            id="scans"
            aria-label="Snapshots"
            value={current.id}
            onChange={(event) => {
              setError("");
              setSelected(Number(event.target.value));
            }}
          >
            {state?.scans.map((scan) => (
              <option key={scan.id} value={scan.id}>
                {scanLabel(scan)}
              </option>
            ))}
          </select>
        )}
        <span id="mode">
          {graph && (graph.model ? "Hybrid search" : "Local search")}
        </span>
        <button disabled={busy} onClick={importFolder}>
          Import folder
        </button>
        <button disabled={busy} onClick={importGitHub}>
          GitHub
        </button>
        <button
          className="primary"
          disabled={busy}
          onClick={() => zip.current?.click()}
        >
          Import ZIP
        </button>
        <input
          ref={zip}
          hidden
          type="file"
          accept=".zip"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void start("upload", { name: file.name }, file);
            event.target.value = "";
          }}
        />
      </header>
      <div id="notice" role="status">
        {error || (importing ? "Starting index…" : job?.status || job?.error)}
        {job?.status && (
          <button disabled={cancelling} onClick={() => void cancel()}>
            Cancel indexing
          </button>
        )}
      </div>
      {current && state ? (
        graph ? (
          <Workspace
            key={current.id}
            scan={current}
            scans={state.scans}
            chat={state.chat}
            graph={graph}
            onError={setError}
            onDelete={() => void remove(current)}
          />
        ) : (
          <p className="loading">Loading snapshot…</p>
        )
      ) : (
        <section id="empty">
          <h1>Follow a change through your code.</h1>
          <p>
            Import a JavaScript or TypeScript project. Source stays on this
            machine.
          </p>
          {state?.legacy && <p role="status">{state.legacy}</p>}
        </section>
      )}
    </>
  );
}

function Workspace({
  scan,
  scans,
  chat,
  graph,
  onError,
  onDelete,
}: {
  scan: Scan;
  scans: Scan[];
  chat: string;
  graph: Overview;
  onError: (message: string) => void;
  onDelete: () => void;
}) {
  const { id } = scan;
  const { nodes } = graph;
  const [tab, setTab] = useState<Tab>("ask");
  const [focus, setFocus] = useState(
    nodes.find((node) => node.kind === "function")?.id ?? 0,
  );
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState<Answer>();
  const [answerStatus, setAnswerStatus] = useState("");
  const [direction, setDirection] = useState("in");
  const [depth, setDepth] = useState(2);
  const [target, setTarget] = useState("");
  const [paths, setPaths] = useState<ImpactPath[]>();
  const [trace, setTrace] = useState<{ path: Edge[] | null }>();
  const [baseline, setBaseline] = useState<number>();
  const [changes, setChanges] = useState<Change[]>();
  const [source, setSource] = useState<SourceSelection>();
  const sourceRequest = useRef<AbortController>(null);
  const queryRequest = useRef<AbortController>(null);
  const impactRequest = useRef<AbortController>(null);
  const baselines = scans
    .filter((candidate) => candidate.id !== id)
    .sort(
      (a, b) => Number(b.name === scan.name) - Number(a.name === scan.name),
    );
  const base =
    baselines.find((candidate) => candidate.id === baseline)?.id ??
    baselines[0]?.id;

  const openSource = useCallback(
    async (nodeId: number, start?: number, end?: number) => {
      const node = nodes[nodeId];
      if (!node) return;
      sourceRequest.current?.abort();
      const request = new AbortController();
      sourceRequest.current = request;
      try {
        const { text } = await api<{ text: string }>(
          "source",
          { id, node: nodeId },
          { signal: request.signal },
        );
        if (!request.signal.aborted) {
          setSource({
            node,
            text,
            start: start ?? node.start,
            end: end ?? node.end,
          });
        }
      } catch (cause) {
        if (!request.signal.aborted) onError(errorMessage(cause));
      }
    },
    [id, nodes, onError],
  );
  useEffect(() => {
    const initial = nodes.find((node) => node.kind === "function")?.id ?? 0;
    void openSource(initial);
    return () => {
      sourceRequest.current?.abort();
      queryRequest.current?.abort();
      impactRequest.current?.abort();
    };
  }, [nodes, openSource]);

  const select = useCallback(
    (node: number) => {
      setFocus(node);
      setTab("impact");
      void openSource(node);
    },
    [openSource],
  );

  function openEvidence(hit: Evidence) {
    setFocus(hit.id);
    void openSource(hit.id, hit.start, hit.end);
  }

  useEffect(() => {
    if (tab !== "impact" || !nodes[focus]) return;
    const request = new AbortController();
    impactRequest.current = request;
    void api<ImpactPath[]>(
      "impact",
      { id, node: focus, dir: direction, depth },
      { signal: request.signal },
    )
      .then((result) => {
        if (!request.signal.aborted) {
          setTrace(undefined);
          setPaths(result);
        }
      })
      .catch((cause: unknown) => {
        if (!request.signal.aborted) onError(errorMessage(cause));
      });
    return () => impactRequest.current?.abort();
  }, [tab, nodes, id, focus, direction, depth, onError]);

  useEffect(() => {
    if (tab !== "diff" || base === undefined) return;
    const request = new AbortController();
    void api<Change[]>("compare", { id, base }, { signal: request.signal })
      .then((result) => {
        if (!request.signal.aborted) setChanges(result);
      })
      .catch((cause: unknown) => {
        if (!request.signal.aborted) onError(errorMessage(cause));
      });
    return () => request.abort();
  }, [tab, id, base, onError]);

  async function search() {
    queryRequest.current?.abort();
    const request = new AbortController();
    queryRequest.current = request;
    setAnswer(undefined);
    setAnswerStatus("Retrieving evidence…");
    try {
      const result = await api<Answer>(
        "ask",
        { id, q: query },
        { signal: request.signal },
      );
      if (request.signal.aborted) return;
      setAnswer(result);
      const first = result.results[0];
      if (first) {
        setFocus(first.id);
        void openSource(first.id, first.start, first.end);
      }
    } catch (cause) {
      if (!request.signal.aborted) setAnswerStatus(errorMessage(cause));
    }
  }

  async function tracePath() {
    const value = target.trim();
    const exactId = nodes.find((node) => String(node.id) === value);
    const matches = exactId
      ? [exactId]
      : nodes.filter((node) => node.name === value);
    if (matches.length !== 1) {
      onError("Choose a unique symbol name or ID.");
      return;
    }
    onError("");
    impactRequest.current?.abort();
    const request = new AbortController();
    impactRequest.current = request;
    try {
      const result = await api<{ path: Edge[] | null }>(
        "trace",
        {
          id,
          node: focus,
          target: matches[0].id,
        },
        { signal: request.signal },
      );
      if (!request.signal.aborted) setTrace(result);
    } catch (cause) {
      if (!request.signal.aborted) onError(errorMessage(cause));
    }
  }

  async function download() {
    try {
      const data = await api<unknown>("graph", { id });
      downloadText(
        JSON.stringify(data),
        `graph-${id}.json`,
        "application/json",
      );
    } catch (cause) {
      onError(errorMessage(cause));
    }
  }

  function renderPath(edges: Edge[]) {
    const items = [edges[0].from, ...edges.map((edge) => edge.to)];
    return (
      <div className="chain">
        {items.map((nodeId, index) => {
          const node = nodes[nodeId];
          const edge = edges[index];
          return (
            <Fragment key={nodeId}>
              <button
                title={`${node.path}:${node.start}`}
                className={focus === nodeId ? "active" : ""}
                onClick={() => select(nodeId)}
              >
                {node.name}
              </button>
              {edge && (
                <button
                  className="edge"
                  title={`Open evidence in ${nodes[edge.from].path}:${edge.line}`}
                  onClick={() =>
                    void openSource(edge.from, edge.line, edge.line)
                  }
                >
                  {edge.type} · {edge.confidence} · L{edge.line} →
                </button>
              )}
            </Fragment>
          );
        })}
      </div>
    );
  }

  const matching = nodes.filter((node) =>
    `${node.name} ${node.path}`.toLowerCase().includes(filter.toLowerCase()),
  );
  const symbol = nodes[focus];
  return (
    <main>
      <aside>
        <small>EXPLORER</small>
        <input
          id="filter"
          placeholder="Filter symbols or paths"
          aria-label="Filter symbols"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
        <div id="tree">
          {matching.slice(0, 350).map((node) => (
            <button
              key={node.id}
              className={node.kind === "file" ? "file" : "sym"}
              title={`${node.path}:${node.start}`}
              onClick={() => select(node.id)}
            >
              <span aria-hidden="true">
                {node.kind === "file" ? "▤" : node.kind.slice(0, 2)}
              </span>
              {node.name}
            </button>
          ))}
          {matching.length > 350 && <p>Filter to see more results.</p>}
        </div>
      </aside>
      <article>
        <div id="stats">
          {graph.files} files / {nodes.length - graph.files} symbols /{" "}
          {graph.edges} relationships
        </div>
        <nav aria-label="Snapshot views">
          {(Object.keys(tabs) as Tab[]).map((name) => (
            <button
              key={name}
              className={tab === name ? "on" : ""}
              aria-pressed={tab === name}
              onClick={() => setTab(name)}
            >
              {tabs[name]}
            </button>
          ))}
        </nav>
        {tab === "ask" && (
          <section>
            <h2>Ask this snapshot</h2>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void search();
              }}
            >
              <input
                required
                aria-label="Search question"
                placeholder="Search for symbols or source"
                maxLength={1000}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <button className="primary">Search</button>
            </form>
            <div id="answer" role="status">
              {answer
                ? [answer.answer, answer.warning].filter(Boolean).join("\n")
                : answerStatus}
            </div>
            {answer?.results.map((hit, index) => {
              const node = nodes[hit.id];
              return (
                <button
                  className="hit"
                  key={hit.id}
                  onClick={() => openEvidence(hit)}
                >
                  [{index + 1}] {node.name}
                  <small>
                    {node.path} · L{hit.start}–{hit.end}
                  </small>
                  <p>{hit.reason}</p>
                </button>
              );
            })}
          </section>
        )}
        <Chat
          snapshot={id}
          model={chat}
          nodes={nodes}
          active={tab === "chat"}
          onEvidence={openEvidence}
        />
        {tab === "impact" && (
          <section>
            <h2>
              {symbol
                ? `${symbol.qualifiedName || symbol.name} · #${focus}`
                : "Dependencies"}
            </h2>
            {symbol && (
              <>
                {symbol.stableId && (
                  <p className="stable-id">
                    <span>Stable ID</span> <code>{symbol.stableId}</code>
                  </p>
                )}
                {symbol.kind !== "file" && (
                  <RenamePreview
                    key={symbol.id}
                    snapshot={id}
                    node={symbol.id}
                    name={symbol.name}
                  />
                )}
                <div className="row">
                  <select
                    aria-label="Direction"
                    value={direction}
                    onChange={(event) => {
                      setDirection(event.target.value);
                      setPaths(undefined);
                      setTrace(undefined);
                    }}
                  >
                    <option value="in">Affected callers</option>
                    <option value="out">Dependencies</option>
                  </select>
                  <select
                    aria-label="Depth"
                    value={depth}
                    onChange={(event) => {
                      setDepth(Number(event.target.value));
                      setPaths(undefined);
                      setTrace(undefined);
                    }}
                  >
                    {[1, 2, 3, 4, 5, 6].map((hop) => (
                      <option key={hop}>{hop}</option>
                    ))}
                  </select>
                  hops
                </div>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void tracePath();
                  }}
                >
                  <input
                    required
                    list="names"
                    aria-label="Trace target"
                    placeholder="Trace to symbol ID or unique name"
                    value={target}
                    onChange={(event) => setTarget(event.target.value)}
                  />
                  <datalist id="names">
                    {nodes.slice(0, 2500).map((node) => (
                      <option key={node.id} value={node.id}>
                        {node.name} · {node.path}
                      </option>
                    ))}
                  </datalist>
                  <button>Trace →</button>
                </form>
                {trace ? (
                  trace.path?.length ? (
                    renderPath(trace.path)
                  ) : (
                    <p>
                      {trace.path
                        ? "Same symbol"
                        : "No directed path within 12 hops."}
                    </p>
                  )
                ) : paths ? (
                  <>
                    <p>
                      {paths.length} reachable symbols · shortest paths · click
                      a line to inspect
                    </p>
                    {paths.length > 0 ? (
                      <Suspense fallback={<p>Loading graph…</p>}>
                        <DependencyMap
                          paths={paths}
                          nodes={nodes}
                          focus={focus}
                          onSelect={select}
                        />
                      </Suspense>
                    ) : (
                      <p>
                        No resolved paths here. Try the other direction or
                        select a different symbol.
                      </p>
                    )}
                    {paths.slice(0, 150).map((path) => (
                      <Fragment key={path.id}>
                        {renderPath(
                          direction === "in"
                            ? [...path.via].reverse()
                            : path.via,
                        )}
                      </Fragment>
                    ))}
                  </>
                ) : (
                  <p>Loading paths…</p>
                )}
              </>
            )}
          </section>
        )}
        {tab === "diff" && <GitChanges snapshot={id} />}
        {tab === "diff" && (
          <section>
            <h2>Compare this snapshot with</h2>
            {base === undefined ? (
              <p>Index another version to compare changes.</p>
            ) : (
              <>
                <select
                  aria-label="Baseline"
                  value={base}
                  onChange={(event) => {
                    setChanges(undefined);
                    setBaseline(Number(event.target.value));
                  }}
                >
                  {baselines.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {scanLabel(candidate)}
                    </option>
                  ))}
                </select>
                {changes && (
                  <>
                    <p>
                      {changes.length} changes · select a current symbol to
                      inspect impact
                    </p>
                    {changes.slice(0, 500).map((change, index) => {
                      const label = `${change.state} · ${change.name} — ${change.path}`;
                      const node = change.id;
                      return node === undefined ? (
                        <p key={index}>{label}</p>
                      ) : (
                        <button
                          key={index}
                          className="hit"
                          onClick={() => select(node)}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </>
                )}
              </>
            )}
          </section>
        )}
        {tab === "insights" && (
          <Insights snapshot={id} nodes={nodes} onSelect={select} />
        )}
        {tab === "info" && (
          <section>
            <h2>Index details</h2>
            <p id="metadata">
              {[
                scan.created,
                `Content fingerprint ${scan.revision}`,
                `${graph.unresolved} of ${graph.calls} calls and constructors unresolved (including external code).`,
                `${graph.model || "BM25"} · ${chat || "No chat model"}`,
              ].join("\n")}
            </p>
            <div className="row">
              <button onClick={() => void download()}>Export graph JSON</button>
              <button onClick={onDelete}>Delete snapshot</button>
            </div>
            <h3>Index diagnostics</h3>
            {graph.warnings.length > 0 ? (
              <ul className="index-diagnostics">
                {graph.warnings.map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            ) : (
              <p>No skipped files or index warnings.</p>
            )}
          </section>
        )}
      </article>
      <Suspense
        fallback={
          <section id="reader">
            <small>SOURCE</small>
            <h3>Loading source…</h3>
          </section>
        }
      >
        <Reader source={source} />
      </Suspense>
    </main>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing application root");
createRoot(root).render(<App />);
