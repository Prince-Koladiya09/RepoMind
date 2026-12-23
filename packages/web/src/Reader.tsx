import { useEffect, useRef } from "react";
import { EditorState, RangeSetBuilder, StateField } from "@codemirror/state";
import { Decoration, EditorView, lineNumbers } from "@codemirror/view";
import { javascript } from "@codemirror/lang-javascript";
import { minimalSetup } from "codemirror";
import type { SymbolNode } from "./api.js";

export interface SourceSelection {
  node: SymbolNode;
  start: number;
  end: number;
  text: string;
}

export default function Reader({ source }: { source?: SourceSelection }) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!source || !container.current) return;
    const first = Math.max(1, source.start - 80);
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
        EditorView.editable.of(false),
        EditorView.contentAttributes.of({
          tabindex: "0",
          "aria-label": "Source code",
        }),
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
    view.dispatch({
      effects: EditorView.scrollIntoView(view.state.doc.line(line).from, {
        y: "start",
        yMargin: 60,
      }),
    });
    return () => view.destroy();
  }, [source]);

  return (
    <section id="reader">
      <small>SOURCE</small>
      <h3 id="filename">
        {source
          ? `${source.node.path} · ${source.start}–${source.end}`
          : "Select a symbol"}
      </h3>
      <div id="code" ref={container} />
    </section>
  );
}
