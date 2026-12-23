import { useEffect, useRef } from "react";
import cytoscape, { type ElementDefinition } from "cytoscape";
import type { ImpactPath, SymbolNode } from "./api.js";

export default function DependencyMap({
  paths,
  nodes,
  focus,
  onSelect,
}: {
  paths: ImpactPath[];
  nodes: SymbolNode[];
  focus: number;
  onSelect: (id: number) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!container.current) return;
    const layers = new Map<number, number>();
    const visible = [{ id: focus, via: [] }, ...paths.slice(0, 30)];
    const elements: ElementDefinition[] = [];
    for (const item of visible) {
      const depth = item.via.length;
      const index = layers.get(depth) ?? 0;
      layers.set(depth, index + 1);
      elements.push({
        data: { id: String(item.id), label: nodes[item.id]?.name },
        classes: item.id === focus ? "focus" : "",
        position: { x: depth * 170, y: index * 55 },
      });
      const edge = item.via.at(-1);
      if (edge) {
        elements.push({
          data: { source: String(edge.from), target: String(edge.to) },
        });
      }
    }
    const map = cytoscape({
      container: container.current,
      elements,
      layout: { name: "preset", padding: 20 },
      autoungrabify: true,
      style: [
        {
          selector: "node",
          style: {
            label: "data(label)",
            width: 126,
            height: 30,
            shape: "roundrectangle",
            "background-color": "#eeeefe",
            color: "#353069",
            "text-valign": "center",
            "font-size": 13,
            "text-max-width": "112px",
            "text-wrap": "ellipsis",
          },
        },
        {
          selector: ".focus",
          style: { "background-color": "#5042cc", color: "white" },
        },
        {
          selector: "edge",
          style: {
            "curve-style": "bezier",
            "target-arrow-shape": "triangle",
            "line-color": "#8c95af",
            "target-arrow-color": "#8c95af",
            width: 1,
          },
        },
      ],
    });
    map.on("tap", "node", (event) => onSelect(Number(event.target.id())));
    return () => map.destroy();
  }, [paths, nodes, focus, onSelect]);
  return <div className="map" ref={container} aria-hidden="true" />;
}
