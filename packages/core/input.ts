import { adapter } from "./analyze.ts";
import fs from "node:fs/promises";
import path from "node:path";
import yauzl from "yauzl";
import ignore from "ignore";
export class Inputs extends Map<string, string> {
  warnings: string[] = [];
  configs = new Map<string, string>();
}
const limit = 524288;
const excluded =
  /(^|\/)(node_modules|dist|vendor|build|coverage|out|target|__generated__|\.git|\.repomind)\//;
const config = /(^|\/)([^/]+\.json|\.gitignore|\.repomindignore)$/;
function collector() {
  const files = new Inputs(),
    raw = new Map<string, Buffer>();
  let bytes = 0;
  function add(name: string, b: Buffer) {
    if (
      name.length > 512 ||
      name.split("/").some((x) => !x || x === ".." || x === ".") ||
      raw.has(name)
    )
      throw Error("Invalid or duplicate path");
    if ((bytes += b.length) > 32 * 1024 ** 2)
      throw Error("Expanded input exceeds 32 MiB");
    raw.set(name, b);
  }
  function accept(name: string, size: number) {
    if (!adapter.discover(name) && !config.test(name)) return false;
    if (excluded.test(name)) {
      if (adapter.discover(name))
        files.warnings.push(name + ": skipped output or dependency");
      return false;
    }
    if (size > limit) {
      files.warnings.push(name + ": skipped over 512 KiB");
      return false;
    }
    return true;
  }
  function finish(prefix = "") {
    const rules = [...raw]
      .filter(([p]) => /(^|\/)\.(gitignore|repomindignore)$/.test(p))
      .map(([p, b]) => ({
        dir: p.slice(prefix.length, p.lastIndexOf("/") + 1),
        rule: ignore().add(b.toString()),
      }))
      .sort((a, b) => a.dir.length - b.dir.length);
    let used = 0;
    for (const [key, b] of raw) {
      const p = key.slice(prefix.length);
      if (/(^|\/)\.(gitignore|repomindignore)$/.test(p)) continue;
      let ignored = false;
      for (const { dir, rule } of rules)
        if (p.startsWith(dir)) {
          const m = rule.test(p.slice(dir.length));
          if (m.ignored) ignored = true;
          if (m.unignored) ignored = false;
        }
      const skip = (why: string) => files.warnings.push(p + ": skipped " + why);
      if (ignored) {
        skip("ignored");
        continue;
      }
      const s = b.toString("utf8").replace(/^\uFEFF/, "");
      if (config.test(p)) {
        files.configs.set(p, s);
        continue;
      }
      if (b.includes(0)) {
        skip("binary");
        continue;
      }
      if (
        /\.(min|generated|d)\.[jt]sx?$/i.test(p) ||
        /@generated|generated .*do not edit/i.test(s.slice(0, 250))
      ) {
        skip("generated");
        continue;
      }
      if ((used += b.length) > 12 * 1024 ** 2 || files.size >= 2500)
        throw Error("Project limit exceeded (2500 files or 12 MiB source)");
      files.set(p, s);
    }
    return files;
  }
  return { accept, add, finish, files };
}
export async function folder(root: string) {
  const c = collector();
  async function visit(dir: string) {
    for (const entry of await fs.readdir(path.join(root, dir), {
      withFileTypes: true,
    })) {
      const p = dir + entry.name;
      if (entry.isDirectory()) {
        if (excluded.test(p + "/"))
          c.files.warnings.push(p + "/: skipped output or dependency");
        else await visit(p + "/");
      } else if (entry.isFile() && (adapter.discover(p) || config.test(p))) {
        const file = path.join(root, p);
        if (c.accept(p, (await fs.stat(file)).size))
          c.add(p, await fs.readFile(file));
      }
    }
  }
  await visit("");
  return c.finish();
}
export async function archive(data: Buffer) {
  const c = collector();
  const zip = await new Promise<yauzl.ZipFile>((ok, fail) =>
    yauzl.fromBuffer(
      data,
      { lazyEntries: true, strictFileNames: true },
      (error, z) => (error ? fail(error) : ok(z)),
    ),
  );
  if (zip.entryCount > 30000) throw Error("Too many archive entries");
  let prefix: string | undefined;
  return new Promise<Inputs>((ok, fail) => {
    zip
      .on("error", fail)
      .on("end", () => {
        try {
          ok(c.finish(prefix));
        } catch (e) {
          fail(e);
        }
      })
      .on("entry", (e: yauzl.Entry) => {
        const p = e.fileName;
        if (!p.endsWith("/")) {
          prefix ??= p.slice(0, p.indexOf("/") + 1);
          if (!p.startsWith(prefix)) prefix = "";
        }
        if (!c.accept(p, e.uncompressedSize)) return zip.readEntry();
        if (e.isEncrypted()) {
          c.files.warnings.push(p + ": skipped encrypted");
          return zip.readEntry();
        }
        zip.openReadStream(e, (err, stream) => {
          if (err) return fail(err);
          const parts: Buffer[] = [];
          let size = 0;
          stream
            .on("error", fail)
            .on("data", (b: Buffer) => {
              if ((size += b.length) > limit)
                stream.destroy(Error("Invalid ZIP size"));
              else parts.push(b);
            })
            .on("end", () => {
              try {
                c.add(p, Buffer.concat(parts));
                zip.readEntry();
              } catch (error) {
                fail(error);
              }
            });
        });
      });
    zip.readEntry();
  });
}
