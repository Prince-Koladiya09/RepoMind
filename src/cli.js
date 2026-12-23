import { resolve, basename } from "node:path";
import { index } from "./indexer.js";
import { list, load } from "./store.js";
import { walk, ask } from "./engine.js";
const [cmd, value, ...args] = process.argv.slice(2);
if (cmd === "index") {
  const root = resolve(value || ".");
  console.log(
    "Snapshot",
    await index({ root, name: args.join(" ") || basename(root) }),
  );
} else if (cmd === "list") console.table(list());
else if (["ask", "impact", "export"].includes(cmd)) {
  const g = load(Number(value));
  if (cmd === "ask")
    console.log(JSON.stringify(await ask(g, args.join(" ")), null, 2));
  if (cmd === "export")
    console.log(JSON.stringify({ nodes: g.nodes, edges: g.edges }));
  if (cmd === "impact") {
    const matches = g.nodes.filter(
      (n) => n.name === args[0] || String(n.id) === args[0],
    );
    if (matches.length !== 1) console.log("Choose a unique symbol ID", matches);
    else
      console.table(
        walk(g, matches[0].id, "in", 5).map(({ id, via }) => ({
          name: g.nodes[id].name,
          path: g.nodes[id].path,
          hops: via.length,
        })),
      );
  }
} else
  console.log(
    "index <directory> [name] | list | ask <id> <question> | impact <id> <symbol> | export <id>",
  );
