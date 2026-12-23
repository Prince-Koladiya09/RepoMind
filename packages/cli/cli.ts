import { changes } from "../core/changes.ts";
import { resolve, basename } from "node:path";
import { index } from "../core/indexer.ts";
import { list, load } from "../core/store.ts";
import { respond } from "../core/chat.ts";
import { walk } from "../core/engine.ts";
async function main() {
  const [cmd, value, ...args] = process.argv.slice(2);
  if (cmd === "changes") {
    const report = await changes(resolve(value || "."), args[0], args[1]);
    console.log(report.markdown);
    if (report.risk >= 60) process.exitCode = 2;
    return;
  }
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
      console.log(
        JSON.stringify(await respond(g, args.join(" "), [], () => {}), null, 2),
      );
    if (cmd === "export")
      console.log(JSON.stringify({ nodes: g.nodes, edges: g.edges }));
    if (cmd === "impact") {
      const matches = g.nodes.filter(
        (n) => n.name === args[0] || String(n.id) === args[0],
      );
      if (matches.length !== 1)
        console.log("Choose a unique symbol ID", matches);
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
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
