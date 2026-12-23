import { useEffect, useState } from "react";
import {
  api,
  downloadText,
  errorMessage,
  type InsightsReport,
  type SymbolNode,
} from "./api.js";

export default function Insights({
  snapshot,
  nodes,
  onSelect,
}: {
  snapshot: number;
  nodes: SymbolNode[];
  onSelect: (id: number) => void;
}) {
  const [report, setReport] = useState<InsightsReport>();
  const [error, setError] = useState("");
  useEffect(() => {
    const request = new AbortController();
    void api<InsightsReport>(
      "insights",
      { id: snapshot },
      { signal: request.signal },
    )
      .then((result) => {
        if (!request.signal.aborted) setReport(result);
      })
      .catch((cause: unknown) => {
        if (!request.signal.aborted) setError(errorMessage(cause));
      });
    return () => request.abort();
  }, [snapshot]);

  function symbolLink(node: SymbolNode | undefined, fallback: string) {
    if (!node) return fallback;
    return (
      <button
        type="button"
        className="insight-link"
        title={`${node.path}:${node.start}`}
        onClick={() => onSelect(node.id)}
      >
        {node.kind === "file" ? node.path : node.qualifiedName || node.name}
      </button>
    );
  }

  const files = new Map(
    nodes
      .filter((node) => node.kind === "file")
      .map((node) => [node.path, node]),
  );
  return (
    <section className="insights">
      <h2>Architecture insights</h2>
      {error && <p role="alert">{error}</p>}
      {!error && !report && <p role="status">Loading insights.</p>}
      {report && (
        <>
          <p>
            <button
              onClick={() =>
                downloadText(
                  report.markdown,
                  `architecture-${snapshot}.md`,
                  "text/markdown",
                )
              }
            >
              Export architecture Markdown
            </button>
          </p>
          <h3>Central symbols</h3>
          {report.central.length > 0 ? (
            <ol>
              {report.central.map(({ id, score }) => (
                <li key={id}>
                  {symbolLink(nodes[id], `Symbol #${id}`)} · PageRank{" "}
                  {score.toPrecision(4)}
                </li>
              ))}
            </ol>
          ) : (
            <p>None found.</p>
          )}
          {(
            [
              ["Entry points", report.entries],
              ["Possible dead code", report.possibleDead],
            ] as const
          ).map(([heading, ids]) => (
            <div key={heading}>
              <h3>{heading}</h3>
              {ids.length > 0 ? (
                <ul>
                  {ids.map((id) => (
                    <li key={id}>{symbolLink(nodes[id], `Symbol #${id}`)}</li>
                  ))}
                </ul>
              ) : (
                <p>None found.</p>
              )}
            </div>
          ))}
          {(
            [
              ["Module clusters", report.clusters],
              ["Circular dependencies", report.cycles],
            ] as const
          ).map(([heading, groups]) => (
            <div key={heading}>
              <h3>{heading}</h3>
              {groups.length > 0 ? (
                <ol>
                  {groups.map((paths, index) => (
                    <li key={index}>
                      <ul>
                        {paths.map((path, member) => (
                          <li key={member}>
                            {symbolLink(files.get(path), path)}
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ol>
              ) : (
                <p>None found.</p>
              )}
            </div>
          ))}
          <h3>Execution flows</h3>
          {report.flows.length > 0 ? (
            <ul>
              {report.flows.map((ids, index) => (
                <li key={index}>
                  <ol>
                    {ids.map((id, step) => (
                      <li key={step}>
                        {symbolLink(nodes[id], `Symbol #${id}`)}
                      </li>
                    ))}
                  </ol>
                </li>
              ))}
            </ul>
          ) : (
            <p>None found.</p>
          )}
        </>
      )}
    </section>
  );
}
