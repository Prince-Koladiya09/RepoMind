import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
const cwd = resolve(import.meta.dirname, "../..");
const git = (...args: string[]) =>
  execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
const phaseRefs = git(
  "log",
  "--first-parent",
  "--reverse",
  "--format=%H %s",
  "main",
)
  .split("\n")
  .flatMap((line) => {
    const match = /^([a-f0-9]+) feat\(phase-(\d+)\): (.+)$/.exec(line);
    return match
      ? [{ sha: match[1], number: Number(match[2]), title: match[3] }]
      : [];
  });
if (!phaseRefs.length || phaseRefs.some((p, i) => p.number !== i + 1))
  throw Error("Expected consecutive phase commits on main");
const branch = "refs/heads/main";
function remoteHead() {
  return git("ls-remote", "--heads", "origin", branch).split(/\s/)[0];
}
if (!process.argv.includes("--push")) {
  console.table(phaseRefs);
  console.log(
    "Use npm run phases -- --push to publish these checkpoints to origin/main.",
  );
} else {
  let current = remoteHead();
  const index = phaseRefs.findIndex((p) => p.sha === current);
  if (current && index === -1)
    throw Error(
      "Remote main is not a known phase checkpoint. Review the history before publishing.",
    );
  for (const phase of phaseRefs.slice(index + 1)) {
    if (remoteHead() !== current)
      throw Error(
        "Remote main changed. Review the new history before retrying.",
      );
    git("push", "origin", phase.sha + ":" + branch);
    current = remoteHead();
    if (current !== phase.sha)
      throw Error("Remote verification failed for phase " + phase.number);
    console.log("Verified phase " + phase.number + " at " + current);
  }
  console.log("All " + phaseRefs.length + " phase checkpoints published.");
}
