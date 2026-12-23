import { useEffect, useRef, useState } from "react";
import { EditorState, RangeSetBuilder, StateField } from "@codemirror/state";
import { Decoration, EditorView, keymap, lineNumbers } from "@codemirror/view";
import { javascript } from "@codemirror/lang-javascript";
import { minimalSetup } from "codemirror";
import { api, errorMessage, type SymbolNode } from "./api.js";
import "./Reader.css";

export interface SourceSelection {
  node: SymbolNode;
  start: number;
  end: number;
  text: string;
}

interface Location {
  node: number;
  path: string;
  line: number;
  column: number;
}
type Navigation = { definitions: Location[]; references: Location[] };
type NavigationKind = keyof Navigation;

export default function Reader({
  source,
  snapshot,
  onOpen,
}: {
  source?: SourceSelection;
  snapshot: number;
  onOpen: (nodeId: number, start?: number, end?: number) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView>(null);
  const request = useRef<AbortController>(null);
  const open = useRef(onOpen);
  const [locations, setLocations] = useState<Location[]>([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const first = Math.max(1, (source?.start ?? 1) - 80);

  useEffect(() => {
    open.current = onOpen;
  }, [onOpen]);

  async function navigate(
    kind: NavigationKind,
    view: EditorView,
    id: number,
    node: number,
    firstLine: number,
  ) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLocations([]);
    setError("");
    const label = kind === "definitions" ? "definition" : "reference";
    setStatus(
      kind === "definitions" ? "Finding definition?" : "Finding references?",
    );
    const { state } = view;
    const { from } = state.selection.main;
    const line = state.doc.lineAt(from);
    try {
      const result = await api<Navigation>(
        "navigate",
        {
          id,
          node,
          line: line.number + firstLine - 1,
          column: from - line.from + 1,
        },
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      const matches = result[kind];
      if (kind === "definitions" && matches.length === 1) {
        const [match] = matches;
        setStatus("");
        open.current(match.node, match.line, match.line);
        return;
      }
      setLocations(matches);
      setStatus(
        matches.length
          ? matches.length + " " + label + (matches.length === 1 ? "" : "s")
          : "No indexed " + label + " found.",
      );
    } catch (cause) {
      if (controller.signal.aborted) return;
      setStatus("");
      setError(errorMessage(cause));
    }
  }

  useEffect(() => {
    setLocations([]);
    setStatus("");
    setError("");
    if (!source || !container.current) return;
    const lines = source.text
      .split(/\r?\n/)
      .slice(first - 1, source.start + 400);
    const highlight = StateField.define({
      create(state: EditorState) {
        const ranges = new RangeSetBuilder<Decoration>();
        for (
          let line = Math.max(1, source.start - first + 1);
          line <= Math.min(state.doc.lines, source.end - first + 1);
          line++
        ) {
          const { from } = state.doc.line(line);
          ranges.add(from, from, Decoration.line({ class: "hl" }));
        }
        return ranges.finish();
      },
      update: (ranges) => ranges,
      provide: (field) => EditorView.decorations.from(field),
    });
    const view = new EditorView({
      doc: lines.join("\n"),
      parent: container.current,
      extensions: [
        minimalSetup,
        lineNumbers({ formatNumber: (line) => String(line + first - 1) }),
        javascript({
          typescript: /\.[cm]?tsx?$/.test(source.node.path),
          jsx: /\.[jt]sx$/.test(source.node.path),
        }),
        EditorState.readOnly.of(true),
        EditorView.contentAttributes.of({
          tabindex: "0",
          "aria-label": "Source code",
          "aria-keyshortcuts": "F12 Shift+F12",
        }),
        keymap.of([
          {
            key: "F12",
            run(view) {
              void navigate(
                "definitions",
                view,
                snapshot,
                source.node.id,
                first,
              );
              return true;
            },
          },
          {
            key: "Shift-F12",
            run(view) {
              void navigate(
                "references",
                view,
                snapshot,
                source.node.id,
                first,
              );
              return true;
            },
          },
        ]),
        EditorView.theme(
          {
            "&": { height: "100%" },
            ".cm-gutters": {
              backgroundColor: "#142033",
              color: "#adbada",
              border: "none",
            },
            ".cm-content": { fontFamily: "monospace" },
          },
          { dark: true },
        ),
        highlight,
      ],
    });
    const line = Math.min(
      view.state.doc.lines,
      Math.max(1, source.start - first + 1),
    );
    const initial = view.state.doc.line(line);
    const nameOffset = initial.text.indexOf(source.node.name);
    editor.current = view;
    view.dispatch({
      selection: { anchor: initial.from + Math.max(0, nameOffset) },
      effects: EditorView.scrollIntoView(initial.from, {
        y: "start",
        yMargin: 60,
      }),
    });
    return () => {
      request.current?.abort();
      editor.current = null;
      view.destroy();
    };
  }, [first, snapshot, source]);

  function navigateFromToolbar(kind: NavigationKind) {
    if (editor.current && source)
      void navigate(kind, editor.current, snapshot, source.node.id, first);
  }

  return (
    <section id="reader">
      <small>SOURCE</small>
      <h3 id="filename">
        {source
          ? `${source.node.path} · ${source.start}–${source.end}`
          : "Select a symbol"}
      </h3>
      {source && (
        <div className="reader-navigation">
          <div role="group" aria-label="Source navigation">
            <button
              type="button"
              onClick={() => navigateFromToolbar("definitions")}
            >
              Go to definition
            </button>
            <button
              type="button"
              onClick={() => navigateFromToolbar("references")}
            >
              Find references
            </button>
          </div>
          <p>Select a symbol in the code to navigate.</p>
          {status && <p role="status">{status}</p>}
          {error && <p role="alert">{error}</p>}
          {locations.length > 0 && (
            <ul aria-label="Source locations">
              {locations.map((location) => (
                <li
                  key={[location.path, location.line, location.column].join(
                    ":",
                  )}
                >
                  <button
                    type="button"
                    onClick={() =>
                      onOpen(location.node, location.line, location.line)
                    }
                  >
                    {location.path}:{location.line}:{location.column}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div id="code" ref={container} />
    </section>
  );
}
