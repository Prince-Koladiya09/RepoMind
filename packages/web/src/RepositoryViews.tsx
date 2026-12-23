import { useEffect, useState } from "react";
import {
  api,
  errorMessage,
  type Commit,
  type Overview,
  type Scan,
} from "./api.js";

export type Theme = "system" | "light" | "dark";
export type StartView = "ask" | "overview" | "graph";

export function readPreference(key: string) {
  try {
    return localStorage.getItem(`repomind.${key}`);
  } catch {
    return null;
  }
}

export function savePreference(key: string, value: string) {
  try {
    localStorage.setItem(`repomind.${key}`, value);
  } catch {
    // Browser storage can be unavailable.
  }
}

function dateLabel(date: string) {
  const value = new Date(date);
  return Number.isNaN(value.getTime()) ? date : value.toLocaleDateString();
}

export function RepositoryLibrary({
  scans,
  legacy,
  onSelect,
}: {
  scans: Scan[];
  legacy?: string;
  onSelect: (id: number) => void;
}) {
  const groups = new Map<string, Scan[]>();
  for (const scan of scans) {
    const key = scan.root || scan.name;
    const existing = groups.get(key);
    if (existing) existing.push(scan);
    else groups.set(key, [scan]);
  }
  if (!scans.length) {
    return (
      <main id="content" className="library" tabIndex={-1}>
        <section id="empty">
          <h1>Follow a change through your code.</h1>
          <p>
            Import a JavaScript or TypeScript repository from a local folder,
            ZIP archive, or GitHub.
          </p>
          {legacy && <p role="status">{legacy}</p>}
        </section>
      </main>
    );
  }
  return (
    <main id="content" className="library" tabIndex={-1}>
      <h1>Repositories</h1>
      <div className="repo-grid">
        {[...groups].map(([key, snapshots]) => {
          const latest = snapshots[0];
          return (
            <section className="repo-card" key={key}>
              <h2>{latest.name}</h2>
              {latest.root && <p className="repo-path">{latest.root}</p>}
              <ul className="snapshot-list">
                {snapshots.map((scan) => (
                  <li key={scan.id}>
                    <button onClick={() => onSelect(scan.id)}>
                      <span>
                        {scan.branch || "Snapshot"}{" "}
                        <code>{(scan.sha || scan.revision).slice(0, 8)}</code>
                      </span>
                      <time dateTime={scan.created}>
                        {dateLabel(scan.created)}
                      </time>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </main>
  );
}

export function OverviewPanel({
  scan,
  graph,
  onOpen,
}: {
  scan: Scan;
  graph: Overview;
  onOpen: (view: StartView | "info" | "diff") => void;
}) {
  return (
    <section className="dashboard">
      <h2>Snapshot overview</h2>
      <dl className="metric-grid">
        <div>
          <dt>Indexed files</dt>
          <dd>{graph.files.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Symbols</dt>
          <dd>{(graph.nodes.length - graph.files).toLocaleString()}</dd>
        </div>
        <div>
          <dt>Relationships</dt>
          <dd>{graph.edges.toLocaleString()}</dd>
        </div>
      </dl>
      <dl className="snapshot-meta">
        <dt>Indexed</dt>
        <dd>
          <time dateTime={scan.created}>{dateLabel(scan.created)}</time>
        </dd>
        {scan.branch && (
          <>
            <dt>Branch</dt>
            <dd>{scan.branch}</dd>
          </>
        )}
        <dt>{scan.sha ? "Commit" : "Fingerprint"}</dt>
        <dd>
          <code>{scan.sha || scan.revision}</code>
        </dd>
        {scan.root && (
          <>
            <dt>Local folder</dt>
            <dd>{scan.root}</dd>
          </>
        )}
      </dl>
      <div className="row">
        <button className="primary" onClick={() => onOpen("ask")}>
          Search source
        </button>
        <button onClick={() => onOpen("graph")}>Open graph</button>
        <button onClick={() => onOpen("diff")}>Analyze changes</button>
        <button onClick={() => onOpen("info")}>
          Index diagnostics ({graph.warnings.length})
        </button>
      </div>
    </section>
  );
}

export function RepositorySettings({
  scan,
  theme,
  startView,
  watching,
  busy,
  onTheme,
  onStartView,
  onWatch,
  onReindex,
}: {
  scan: Scan;
  theme: Theme;
  startView: StartView;
  watching: boolean;
  busy: boolean;
  onTheme: (theme: Theme) => void;
  onStartView: (view: StartView) => void;
  onWatch: (enabled: boolean) => Promise<void>;
  onReindex: (full: boolean) => void;
}) {
  const [history, setHistory] = useState<Commit[]>();
  const [historyError, setHistoryError] = useState("");
  const [watchPending, setWatchPending] = useState(false);
  useEffect(() => {
    if (!scan.root || !scan.sha) return;
    const request = new AbortController();
    void api<Commit[]>("history", { id: scan.id }, { signal: request.signal })
      .then((commits) => {
        if (!request.signal.aborted) setHistory(commits);
      })
      .catch((cause: unknown) => {
        if (!request.signal.aborted) setHistoryError(errorMessage(cause));
      });
    return () => request.abort();
  }, [scan.id, scan.root, scan.sha]);

  return (
    <section className="repository-settings">
      <h2>Settings</h2>
      <section>
        <h3>Appearance</h3>
        <div className="settings-fields">
          <label>
            Theme
            <select
              value={theme}
              onChange={(event) => onTheme(event.target.value as Theme)}
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <label>
            Default snapshot view
            <select
              value={startView}
              onChange={(event) => onStartView(event.target.value as StartView)}
            >
              <option value="ask">Search</option>
              <option value="overview">Overview</option>
              <option value="graph">Graph</option>
            </select>
          </label>
        </div>
      </section>
      <section>
        <h3>Index maintenance</h3>
        {scan.root ? (
          <>
            <p className="repo-path">{scan.root}</p>
            <label className="watch-option">
              <input
                type="checkbox"
                checked={watching}
                disabled={watchPending}
                onChange={(event) => {
                  setWatchPending(true);
                  void onWatch(event.target.checked).finally(() =>
                    setWatchPending(false),
                  );
                }}
              />{" "}
              Watch for file changes
            </label>
            <div className="row">
              <button disabled={busy} onClick={() => onReindex(false)}>
                Re-index changes
              </button>
              <button disabled={busy} onClick={() => onReindex(true)}>
                Rebuild entire index
              </button>
            </div>
          </>
        ) : (
          <p>Import a local folder to watch files or re-index.</p>
        )}
      </section>
      <section>
        <h3>Commit history</h3>
        {scan.root && scan.sha ? (
          historyError ? (
            <p role="alert">{historyError}</p>
          ) : history ? (
            history.length ? (
              <ol className="commit-list">
                {history.map((commit) => (
                  <li key={commit.sha}>
                    <span>{commit.subject}</span>
                    <div>
                      <code title={commit.sha}>{commit.sha.slice(0, 8)}</code>{" "}
                      <time dateTime={commit.date}>{commit.date}</time>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p>No commits found.</p>
            )
          ) : (
            <p role="status">Loading commits.</p>
          )
        ) : (
          <p>Commit history is available for local Git checkouts.</p>
        )}
      </section>
    </section>
  );
}
