import { useState } from "react";
import { api, downloadText, errorMessage, type RenameReport } from "./api.js";

export default function RenamePreview({
  snapshot,
  node,
  name,
}: {
  snapshot: number;
  node: number;
  name: string;
}) {
  const [replacement, setReplacement] = useState("");
  const [preview, setPreview] = useState<RenameReport>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function rename() {
    const value = replacement.trim();
    if (!value || value === name || loading) return;
    setLoading(true);
    setError("");
    setPreview(undefined);
    try {
      setPreview(
        await api<RenameReport>("rename", { id: snapshot, node, name: value }),
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  return (
    <details className="rename-preview">
      <summary>Rename preview</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void rename();
        }}
      >
        <input
          required
          disabled={loading}
          aria-label="New symbol name"
          placeholder="New symbol name"
          value={replacement}
          onChange={(event) => {
            setReplacement(event.target.value);
            setPreview(undefined);
            setError("");
          }}
        />
        <button
          disabled={
            loading || !replacement.trim() || replacement.trim() === name
          }
        >
          Preview patch
        </button>
      </form>
      {loading && <p role="status">Finding references.</p>}
      {error && <p role="alert">{error}</p>}
      {preview && (
        <>
          <h3>References · {preview.references.length}</h3>
          {preview.references.length > 0 && (
            <ul>
              {preview.references.map(({ path, line }, index) => (
                <li key={index}>
                  <code>
                    {path}:{line}
                  </code>
                </li>
              ))}
            </ul>
          )}
          {preview.patch ? (
            <>
              <h3>Rename patch</h3>
              <pre tabIndex={0}>{preview.patch}</pre>
              <button
                onClick={() =>
                  downloadText(
                    preview.patch,
                    `rename-${node}.patch`,
                    "text/plain",
                  )
                }
              >
                Download patch
              </button>
            </>
          ) : (
            <p>No patch was generated.</p>
          )}
        </>
      )}
    </details>
  );
}
