import { useState } from "react";
import { api, downloadText, errorMessage, type ChangeReport } from "./api.js";

type Source = "working" | "staged" | "compare" | "pull";

export default function GitChanges({ snapshot }: { snapshot: number }) {
  const [source, setSource] = useState<Source>("working");
  const [baseRef, setBaseRef] = useState("");
  const [headRef, setHeadRef] = useState("");
  const [pull, setPull] = useState("");
  const [report, setReport] = useState<ChangeReport>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function analyze() {
    const base =
      source === "compare"
        ? baseRef.trim()
        : source === "pull"
          ? `pr/${pull.trim()}`
          : source;
    if (!base || loading) return;
    const head = source === "compare" ? headRef.trim() || "HEAD" : "HEAD";
    setLoading(true);
    setError("");
    setReport(undefined);
    try {
      setReport(
        await api<ChangeReport>("changes", { id: snapshot, base, head }),
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="git-changes">
      <h2>Git change impact</h2>
      <form
        onChange={() => {
          setReport(undefined);
          setError("");
        }}
        onSubmit={(event) => {
          event.preventDefault();
          void analyze();
        }}
      >
        <label>
          Changes to analyze
          <select
            disabled={loading}
            value={source}
            onChange={(event) => setSource(event.target.value as Source)}
          >
            <option value="working">Working tree</option>
            <option value="staged">Staged changes</option>
            <option value="compare">Commits or branches</option>
            <option value="pull">GitHub pull request</option>
          </select>
        </label>
        {source === "compare" && (
          <>
            <label>
              Base ref
              <input
                required
                disabled={loading}
                placeholder="Branch or commit SHA"
                value={baseRef}
                onChange={(event) => setBaseRef(event.target.value)}
              />
            </label>
            <label>
              Head ref
              <input
                disabled={loading}
                placeholder="HEAD"
                value={headRef}
                onChange={(event) => setHeadRef(event.target.value)}
              />
            </label>
          </>
        )}
        {source === "pull" && (
          <label>
            Pull request number
            <input
              required
              disabled={loading}
              inputMode="numeric"
              pattern="[1-9][0-9]*"
              value={pull}
              onChange={(event) => setPull(event.target.value)}
            />
          </label>
        )}
        <button className="primary" disabled={loading}>
          Analyze changes
        </button>
      </form>
      {loading && <p role="status">Analyzing changes.</p>}
      {error && <p role="alert">{error}</p>}
      {report && (
        <div className="change-report">
          <h3>Heuristic risk score · {report.risk}/100</h3>
          {report.reasons.length > 0 && (
            <ul>
              {report.reasons.map((reason, index) => (
                <li key={index}>{reason}</li>
              ))}
            </ul>
          )}
          <button
            onClick={() =>
              downloadText(
                report.markdown,
                `changes-${snapshot}.md`,
                "text/markdown",
              )
            }
          >
            Export Markdown
          </button>
          <h3>Affected callers by depth</h3>
          {report.callers.length > 0 ? (
            <ul>
              {report.callers.map(({ name, path, depth }, index) => (
                <li key={index}>
                  Depth {depth} · {name} · <code>{path}</code>
                </li>
              ))}
            </ul>
          ) : (
            <p>None found.</p>
          )}
          {(
            [
              ["Changed symbols", report.changed],
              ["Affected routes", report.routes],
              ["Affected exports", report.exports],
              ["Related tests", report.tests],
            ] as const
          ).map(([heading, items]) => (
            <div key={heading}>
              <h3>{heading}</h3>
              {items.length > 0 ? (
                <ul>
                  {items.map((item, index) => (
                    <li key={index}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p>None found.</p>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
