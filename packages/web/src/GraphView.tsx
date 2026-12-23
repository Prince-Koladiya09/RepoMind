import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import cytoscape, { type Core, type ElementDefinition } from "cytoscape";
import {
  api,
  downloadText,
  errorMessage,
  type Edge,
  type SymbolNode,
} from "./api.js";
import "./GraphView.css";

interface GraphData {
  nodes: SymbolNode[];
  edges: Edge[];
}

const nodeLimit = 80;
const edgeLimit = 180;
const nodeWidth = 144;
const nodeHeight = 34;
const edgeColors = ["#657ec1", "#be674b", "#359389", "#a76cbc", "#7e7492"];
const label = (node: SymbolNode) =>
  node.name.length > 19 ? `${node.name.slice(0, 18)}…` : node.name;

function neighborhood(
  index: Map<number, SymbolNode>,
  adjacent: Map<number, Edge[]>,
  root: number,
  expanded: Set<number>,
  kind: string,
  type: string,
) {
  const nodes: SymbolNode[] = [];
  const edges = new Set<Edge>();
  const seen = new Set<number>();
  let limited = false;
  const start = index.get(root);
  if (!start) return { nodes, edges: [], limited };
  nodes.push(start);
  seen.add(root);

  for (const node of nodes) {
    if (!expanded.has(node.id)) continue;
    for (const edge of adjacent.get(node.id) ?? []) {
      if ((type && edge.type !== type) || edges.has(edge)) continue;
      const target = index.get(edge.from === node.id ? edge.to : edge.from);
      if (!target || (target.id !== root && kind && target.kind !== kind))
        continue;
      if (
        (!seen.has(target.id) && nodes.length >= nodeLimit) ||
        edges.size >= edgeLimit
      ) {
        limited = true;
        continue;
      }
      if (!seen.has(target.id)) {
        nodes.push(target);
        seen.add(target.id);
      }
      edges.add(edge);
    }
  }
  return { nodes, edges: [...edges], limited };
}

function palette(container: HTMLElement) {
  const css = getComputedStyle(container);
  return {
    paper: css.getPropertyValue("--graph-surface").trim(),
    background: css.getPropertyValue("--graph-node").trim(),
    foreground: css.getPropertyValue("--graph-text").trim(),
    border: css.getPropertyValue("--graph-border").trim(),
    accent: css.getPropertyValue("--graph-accent").trim(),
  };
}

function svgExport(graph: Core, colors: ReturnType<typeof palette>) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  const bounds = graph.elements().boundingBox();
  const padding = 44;
  svg.setAttribute(
    "viewBox",
    `${bounds.x1 - padding} ${bounds.y1 - padding} ${bounds.w + padding * 2} ${bounds.h + padding * 2}`,
  );
  svg.setAttribute("width", String(bounds.w + padding * 2));
  svg.setAttribute("height", String(bounds.h + padding * 2));
  function add(
    tag: string,
    attributes: Record<string, string | number>,
    parent: SVGElement = svg,
  ) {
    const element = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes))
      element.setAttribute(key, String(value));
    parent.append(element);
    return element;
  }
  add("rect", {
    x: bounds.x1 - padding,
    y: bounds.y1 - padding,
    width: bounds.w + padding * 2,
    height: bounds.h + padding * 2,
    fill: colors.paper,
  });
  const defs = add("defs", {});
  edgeColors.forEach((color, index) => {
    const marker = add(
      "marker",
      {
        id: `arrow-${index}`,
        viewBox: "0 0 10 10",
        refX: 9,
        refY: 5,
        markerWidth: 7,
        markerHeight: 7,
        orient: "auto",
      },
      defs,
    );
    add("path", { d: "M 0 0 L 10 5 L 0 10 z", fill: color }, marker);
  });
  graph.edges().forEach((edge) => {
    const index: number = edge.data("colorIndex");
    const from = edge.sourceEndpoint();
    const to = edge.targetEndpoint();
    const controls = edge.controlPoints() ?? [];
    const curve =
      controls.length === 2
        ? `C ${controls.map(({ x, y }) => `${x} ${y}`).join(" ")}`
        : controls.length === 1
          ? `Q ${controls[0].x} ${controls[0].y}`
          : "L";
    let path = `M ${from.x} ${from.y} ${curve} ${to.x} ${to.y}`;
    if (edge.isLoop()) {
      const { x, y } = edge.source().position();
      const top = y - nodeHeight / 2;
      path = `M ${x - 14} ${top} C ${x - 40} ${top - 42} ${x + 40} ${top - 42} ${x + 14} ${top}`;
    } else if (
      ![from, to, ...controls].every(
        ({ x, y }) => Number.isFinite(x) && Number.isFinite(y),
      )
    ) {
      const source = edge.source().position();
      const target = edge.target().position();
      path = `M ${source.x} ${source.y} L ${target.x} ${target.y}`;
    }
    add("path", {
      d: path,
      fill: "none",
      stroke: edgeColors[index],
      "stroke-width": 1.5,
      "marker-end": `url(#arrow-${index})`,
      ...(edge.data("confidence") === "exact"
        ? {}
        : { "stroke-dasharray": "5 4" }),
    });
  });
  graph.nodes().forEach((node) => {
    const { x, y } = node.position();
    const selected = node.hasClass("graph-selected");
    add("rect", {
      x: x - nodeWidth / 2,
      y: y - nodeHeight / 2,
      width: nodeWidth,
      height: nodeHeight,
      rx: 7,
      fill: colors.background,
      stroke: selected ? colors.accent : colors.border,
      "stroke-width": selected ? 3 : 1,
    });
    const text = add("text", {
      x,
      y,
      fill: colors.foreground,
      "text-anchor": "middle",
      "dominant-baseline": "central",
      "font-family": "system-ui, sans-serif",
      "font-size": 12,
    });
    text.textContent = node.data("label");
    add("title", {}, text).textContent = node.data("qualifiedName");
  });
  return new XMLSerializer().serializeToString(svg);
}

export default function GraphView({
  snapshot,
  nodes,
  focus,
  onSelect,
}: {
  snapshot: number;
  nodes: SymbolNode[];
  focus: number;
  onSelect: (id: number) => void;
}) {
  const [request, setRequest] = useState<{
    snapshot: number;
    graph?: GraphData;
    error?: string;
  }>();
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void api<GraphData>(
      "graph",
      { id: snapshot },
      { signal: controller.signal },
    )
      .then((graph) => {
        if (!controller.signal.aborted) setRequest({ snapshot, graph });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setRequest({ snapshot, error: errorMessage(error) });
      });
    return () => controller.abort();
  }, [snapshot, retry]);

  const result = request?.snapshot === snapshot ? request : undefined;
  return (
    <section className="graph-view" aria-label="Repository graph">
      <div className="graph-heading">
        <h2>Repository graph</h2>
      </div>
      {!result && (
        <p className="graph-notice" role="status">
          Loading repository graph…
        </p>
      )}
      {result?.error && (
        <div className="graph-notice">
          <p role="alert">{result.error}</p>
          <button
            type="button"
            onClick={() => {
              setRequest(undefined);
              setRetry(retry + 1);
            }}
          >
            Retry
          </button>
        </div>
      )}
      {result?.graph &&
        (result.graph.nodes.length || nodes.length ? (
          <Explorer
            key={snapshot}
            snapshot={snapshot}
            data={result.graph}
            nodes={nodes}
            focus={focus}
            onSelect={onSelect}
          />
        ) : (
          <p className="graph-notice" role="status">
            This snapshot has no indexed symbols.
          </p>
        ))}
    </section>
  );
}

function Explorer({
  snapshot,
  data,
  nodes,
  focus,
  onSelect,
}: {
  snapshot: number;
  data: GraphData;
  nodes: SymbolNode[];
  focus: number;
  onSelect: (id: number) => void;
}) {
  const [root, setRoot] = useState(focus);
  const [expanded, setExpanded] = useState(() => new Set([focus]));
  const [kind, setKind] = useState("");
  const [type, setType] = useState("");
  const [exportError, setExportError] = useState("");
  const container = useRef<HTMLDivElement>(null);
  const graph = useRef<Core | null>(null);
  const activate = useRef<(id: number) => void>(() => {});
  const { index, adjacent, kinds, types, colorIndex } = useMemo(() => {
    const symbols = data.nodes.length ? data.nodes : nodes;
    const index = new Map(symbols.map((node) => [node.id, node]));
    const adjacent = new Map<number, Edge[]>();
    for (const edge of data.edges) {
      for (const id of new Set([edge.from, edge.to])) {
        const group = adjacent.get(id);
        if (group) group.push(edge);
        else adjacent.set(id, [edge]);
      }
    }
    const kinds = [...new Set(symbols.map((node) => node.kind))].sort();
    const types = [...new Set(data.edges.map((edge) => edge.type))].sort();
    const colorIndex = new Map(
      types.map((item, index) => [item, index % edgeColors.length]),
    );
    return { index, adjacent, kinds, types, colorIndex };
  }, [data, nodes]);
  const base = index.has(root)
    ? root
    : index.has(focus)
      ? focus
      : (index.keys().next().value ?? root);
  const visible = useMemo(
    () =>
      neighborhood(
        index,
        adjacent,
        base,
        base === root ? expanded : new Set([base]),
        kind,
        type,
      ),
    [index, adjacent, base, root, expanded, kind, type],
  );
  const active = visible.nodes.some((node) => node.id === focus) ? focus : base;

  useEffect(() => {
    activate.current = (id) => {
      setExpanded((previous) =>
        previous.has(id) ? previous : new Set([base, ...previous, id]),
      );
      onSelect(id);
    };
  }, [base, onSelect]);

  useEffect(() => {
    const target = container.current;
    if (!target) return;
    const instance = cytoscape({
      container: target,
      minZoom: 0.15,
      maxZoom: 3,
      autounselectify: true,
      style: [],
    });
    graph.current = instance;
    const restyle = () => {
      const colors = palette(target);
      instance
        .style([
          {
            selector: "node",
            style: {
              label: "data(label)",
              width: nodeWidth,
              height: nodeHeight,
              shape: "roundrectangle",
              "background-color": colors.background,
              color: colors.foreground,
              "border-width": 1,
              "border-color": colors.border,
              "text-valign": "center",
              "font-family": "system-ui, sans-serif",
              "font-size": 12,
            },
          },
          {
            selector: ".graph-selected",
            style: { "border-width": 3, "border-color": colors.accent },
          },
          {
            selector: "edge",
            style: {
              "curve-style": "bezier",
              "target-arrow-shape": "triangle",
              "line-color": "data(color)",
              "target-arrow-color": "data(color)",
              width: 1.5,
            },
          },
          {
            selector: "edge:loop",
            style: { "loop-direction": "0deg", "loop-sweep": "40deg" },
          },
          { selector: ".graph-uncertain", style: { "line-style": "dashed" } },
        ])
        .update();
    };
    restyle();
    instance.on("tap", "node", (event) =>
      activate.current(Number(event.target.id())),
    );
    const resize = new ResizeObserver(() => instance.resize());
    resize.observe(target);
    const theme = new MutationObserver(restyle);
    for (const element of [document.documentElement, document.body]) {
      theme.observe(element, {
        attributes: true,
        attributeFilter: ["class", "data-theme", "style"],
      });
    }
    const systemTheme = matchMedia("(prefers-color-scheme: dark)");
    systemTheme.addEventListener("change", restyle);
    return () => {
      graph.current = null;
      resize.disconnect();
      theme.disconnect();
      systemTheme.removeEventListener("change", restyle);
      instance.destroy();
    };
  }, []);

  useEffect(() => {
    const instance = graph.current;
    if (!instance) return;
    const elements: ElementDefinition[] = visible.nodes.map((node) => ({
      group: "nodes",
      data: {
        id: String(node.id),
        label: label(node),
        qualifiedName: node.qualifiedName,
      },
    }));
    visible.edges.forEach((edge, index) => {
      const color = colorIndex.get(edge.type) ?? 0;
      elements.push({
        group: "edges",
        data: {
          id: `edge-${index}`,
          source: String(edge.from),
          target: String(edge.to),
          color: edgeColors[color],
          colorIndex: color,
          confidence: edge.confidence,
        },
        classes: edge.confidence === "exact" ? "" : "graph-uncertain",
      });
    });
    instance.batch(() => {
      instance.elements().remove();
      instance.add(elements);
    });
    instance
      .layout({
        name: "breadthfirst",
        directed: false,
        roots: [String(base)],
        circle: true,
        padding: 36,
        animate: false,
      })
      .run();
  }, [base, colorIndex, visible]);

  useEffect(() => {
    const instance = graph.current;
    if (!instance) return;
    instance.nodes().removeClass("graph-selected");
    instance.getElementById(String(active)).addClass("graph-selected");
  }, [active, visible]);

  function zoom(factor: number) {
    const instance = graph.current;
    if (!instance) return;
    instance.zoom({
      level: instance.zoom() * factor,
      renderedPosition: { x: instance.width() / 2, y: instance.height() / 2 },
    });
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    const distance = 35;
    const pan = {
      ArrowUp: { x: 0, y: distance },
      ArrowDown: { x: 0, y: -distance },
      ArrowLeft: { x: distance, y: 0 },
      ArrowRight: { x: -distance, y: 0 },
    };
    if (event.key in pan)
      graph.current?.panBy(pan[event.key as keyof typeof pan]);
    else if (event.key === "+" || event.key === "=") zoom(1.25);
    else if (event.key === "-") zoom(0.8);
    else if (event.key === "Home") graph.current?.fit(undefined, 36);
    else return;
    event.preventDefault();
  }

  function reset(next: number) {
    setRoot(next);
    setExpanded(new Set([next]));
  }

  async function save(format: "JSON" | "SVG" | "PNG") {
    const instance = graph.current;
    if (!instance || !container.current) return;
    setExportError("");
    const filename = `repomind-graph-${snapshot}-${base}.${format.toLowerCase()}`;
    try {
      if (format === "JSON") {
        downloadText(
          JSON.stringify(
            {
              snapshot,
              root: base,
              nodes: visible.nodes,
              edges: visible.edges,
            },
            null,
            2,
          ),
          filename,
          "application/json",
        );
      } else if (format === "SVG") {
        downloadText(
          svgExport(instance, palette(container.current)),
          filename,
          "image/svg+xml",
        );
      } else {
        const blob = await instance.png({
          output: "blob-promise",
          full: true,
          maxWidth: 2400,
          maxHeight: 2400,
          bg: palette(container.current).paper,
        });
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      }
    } catch (error) {
      setExportError(errorMessage(error));
    }
  }

  const selected = index.get(active);
  const visibleTypes = [...new Set(visible.edges.map((edge) => edge.type))];
  return (
    <>
      <div className="graph-toolbar">
        <label>
          Node type
          <select
            aria-label="Node type"
            value={kind}
            onChange={(event) => setKind(event.target.value)}
          >
            <option value="">All node types</option>
            {kinds.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label>
          Edge type
          <select
            aria-label="Edge type"
            value={type}
            onChange={(event) => setType(event.target.value)}
          >
            <option value="">All edge types</option>
            {types.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <div className="graph-actions" role="group" aria-label="Graph viewport">
          <button type="button" aria-label="Zoom in" onClick={() => zoom(1.25)}>
            +
          </button>
          <button type="button" aria-label="Zoom out" onClick={() => zoom(0.8)}>
            −
          </button>
          <button
            type="button"
            onClick={() => graph.current?.fit(undefined, 36)}
          >
            Fit graph
          </button>
        </div>
        <div
          className="graph-actions graph-exports"
          role="group"
          aria-label="Export visible graph"
        >
          {(["JSON", "SVG", "PNG"] as const).map((format) => (
            <button
              type="button"
              key={format}
              aria-label={`Export visible graph as ${format}`}
              onClick={() => void save(format)}
            >
              {format}
            </button>
          ))}
        </div>
      </div>
      {exportError && (
        <p className="graph-notice" role="alert">
          {exportError}
        </p>
      )}
      <div className="graph-stage">
        <div
          className="graph-canvas"
          ref={container}
          tabIndex={0}
          onKeyDown={handleKey}
          aria-label="Graph canvas. Use arrow keys to pan, plus or minus to zoom, and Home to fit."
        />
        {!visible.edges.length && (
          <p className="graph-empty" role="status">
            No relationships match this view.
          </p>
        )}
        {visibleTypes.length > 0 && (
          <ul className="graph-legend" aria-label="Visible edge types">
            {visibleTypes.map((item) => (
              <li key={item}>
                <span
                  style={{ background: edgeColors[colorIndex.get(item) ?? 0] }}
                />
                {item}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="graph-footer">
        <p role="status">
          {visible.nodes.length} of {index.size} symbols ·{" "}
          {visible.edges.length} relationships
          {visible.limited &&
            ` · View limit reached (${nodeLimit} symbols or ${edgeLimit} relationships).`}
        </p>
        <p>Select a symbol to open its source and expand its connections.</p>
      </div>
      <div className="graph-selection">
        <label>
          Visible symbol
          <select
            aria-label="Visible symbol"
            value={active}
            onChange={(event) => activate.current(Number(event.target.value))}
          >
            {visible.nodes.map((node) => (
              <option key={node.id} value={node.id}>
                {node.qualifiedName || node.name} · {node.path}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => activate.current(active)}>
          Open and expand
        </button>
        <button
          type="button"
          disabled={focus === base || !index.has(focus)}
          onClick={() => reset(focus)}
        >
          Start from selection
        </button>
        <button
          type="button"
          disabled={expanded.size <= 1}
          onClick={() => reset(base)}
        >
          Collapse branches
        </button>
      </div>
      {selected && (
        <p className="graph-symbol">
          {selected.kind} · {selected.path}:{selected.start}
        </p>
      )}
    </>
  );
}
