import { useEffect, useRef, useState } from "react";
import {
  api,
  errorMessage,
  streamChat,
  type Answer,
  type ConversationTurn,
  type Evidence,
  type SymbolNode,
} from "./api.js";

interface Turn {
  question: string;
  answer: string;
  evidence?: Evidence[];
  warning?: string;
}

function CitedAnswer({
  answer,
  evidence = [],
  nodes,
  onEvidence,
}: {
  answer: string;
  evidence?: Evidence[];
  nodes: SymbolNode[];
  onEvidence: (hit: Evidence) => void;
}) {
  return (
    <p className="chat-answer">
      {answer.split(/(\[\d+\])/g).map((part, index) => {
        const citation = index % 2 ? Number(part.slice(1, -1)) : 0;
        const hit = evidence[citation - 1];
        const node = hit && nodes[hit.id];
        if (!node) return part;
        const location = `${node.path}:${hit.start}-${hit.end}`;
        return (
          <button
            key={index}
            type="button"
            className="citation"
            title={location}
            aria-label={`Open citation ${citation} at ${location}`}
            onClick={() => onEvidence(hit)}
          >
            {part}
          </button>
        );
      })}
    </p>
  );
}

export default function Chat({
  snapshot,
  model,
  nodes,
  active,
  onEvidence,
}: {
  snapshot: number;
  model: string;
  nodes: SymbolNode[];
  active: boolean;
  onEvidence: (hit: Evidence) => void;
}) {
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<{ question: string; answer: string }>();
  const pending = useRef<AbortController>(null);

  useEffect(() => {
    const request = new AbortController();
    void api<ConversationTurn[]>(
      "conversation",
      { id: snapshot },
      { signal: request.signal },
    )
      .then((history) => {
        if (!request.signal.aborted) setTurns(history);
      })
      .catch((cause: unknown) => {
        if (!request.signal.aborted) setHistoryError(errorMessage(cause));
      })
      .finally(() => {
        if (!request.signal.aborted) setHistoryLoading(false);
      });
    return () => {
      request.abort();
      pending.current?.abort();
    };
  }, [snapshot]);

  async function ask() {
    const value = question.trim();
    if (!model || !value || pending.current || historyLoading) return;
    const request = new AbortController();
    pending.current = request;
    setError("");
    setDraft({ question: value, answer: "" });
    try {
      const result: Answer = await streamChat(
        snapshot,
        value,
        (delta) => {
          if (!request.signal.aborted) {
            setDraft(
              (previous) =>
                previous && { ...previous, answer: previous.answer + delta },
            );
          }
        },
        request.signal,
      );
      if (request.signal.aborted) return;
      setTurns((previous) => [
        ...previous,
        {
          question: value,
          answer: result.answer,
          evidence: result.results,
          warning: result.warning,
        },
      ]);
      setQuestion("");
    } catch (cause) {
      if (!request.signal.aborted) setError(errorMessage(cause));
    } finally {
      pending.current = null;
      if (!request.signal.aborted) setDraft(undefined);
    }
  }

  return (
    <section hidden={!active}>
      <h2>Chat with this snapshot</h2>
      <p>
        {model
          ? `Local model · ${model}`
          : "Chat is disabled. Use search to find source evidence."}
      </p>
      {historyLoading && <p role="status">Loading conversation.</p>}
      {historyError && <p role="status">{historyError}</p>}
      {turns.map((turn, index) => (
        <div key={index} className="chat-turn">
          <h3>{turn.question}</h3>
          {turn.answer && (
            <CitedAnswer
              answer={turn.answer}
              evidence={turn.evidence}
              nodes={nodes}
              onEvidence={onEvidence}
            />
          )}
          {turn.warning && <p>{turn.warning}</p>}
          {!turn.answer &&
            turn.evidence?.map((hit, citation) => {
              const node = nodes[hit.id];
              if (!node) return null;
              return (
                <button
                  key={citation}
                  className="hit"
                  onClick={() => onEvidence(hit)}
                >
                  {node.name}
                  <small>
                    {node.path} · L{hit.start}-{hit.end}
                  </small>
                </button>
              );
            })}
        </div>
      ))}
      {draft && (
        <div className="chat-turn" aria-busy="true">
          <h3>{draft.question}</h3>
          <p className="chat-answer">
            {draft.answer || "Retrieving evidence."}
          </p>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {model && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void ask();
          }}
        >
          <input
            required
            disabled={Boolean(draft)}
            aria-label="Chat question"
            maxLength={1000}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
          />
          <button
            className="primary"
            disabled={historyLoading || Boolean(draft) || !question.trim()}
          >
            Send
          </button>
        </form>
      )}
    </section>
  );
}
