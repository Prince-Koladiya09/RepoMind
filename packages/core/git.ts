import { execFileSync } from "node:child_process";
import { watch } from "node:fs";
import { resolve } from "node:path";
export function git(root: string, ...args: string[]) {
  return execFileSync(
    "git",
    [
      "--no-pager",
      "-c",
      "core.fsmonitor=false",
      "-c",
      "core.hooksPath=/dev/null",
      "-C",
      root,
      ...args,
    ],
    {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 20000,
      maxBuffer: 16 * 1024 ** 2,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: "0",
        GIT_OPTIONAL_LOCKS: "0",
      },
    },
  ).trimEnd();
}
export function metadata(root: string) {
  try {
    if (resolve(git(root, "rev-parse", "--show-toplevel")) !== resolve(root))
      return;
    return {
      branch: git(root, "branch", "--show-current") || "detached",
      sha: git(root, "rev-parse", "HEAD"),
    };
  } catch {
    return;
  }
}
export function history(root: string) {
  return git(root, "log", "-100", "--format=%H%x09%as%x09%s")
    .split("\n")
    .map((row) => {
      const [sha, date, ...subject] = row.split("\t");
      return { sha, date, subject: subject.join(" ") };
    });
}
export function revision(root: string, ref: string) {
  return git(
    root,
    "rev-parse",
    "--verify",
    "--end-of-options",
    ref + "^{commit}",
  );
}
export function diff(root: string, base = "working", head = "HEAD") {
  const args =
    base === "working"
      ? []
      : base === "staged"
        ? ["--cached"]
        : [revision(root, base), revision(root, head)];
  return git(
    root,
    "diff",
    "--no-color",
    "--no-ext-diff",
    "--no-textconv",
    "--find-renames",
    "--unified=0",
    ...args,
    "--",
  );
}
export function observe(root: string, onChange: () => void) {
  let timer: NodeJS.Timeout;
  const watcher = watch(root, { recursive: true }, (_, file) => {
    if (
      !file ||
      /(^|[\\/])(\.git|node_modules|\.repomind|dist)([\\/]|$)/.test(file)
    )
      return;
    clearTimeout(timer);
    timer = setTimeout(onChange, 350);
  });
  return () => {
    clearTimeout(timer);
    watcher.close();
  };
}
