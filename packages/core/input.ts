import { adapter } from "./analyze.ts";
import fs from "node:fs/promises";
import path from "node:path";
import yauzl from "yauzl";
export function collect() {
  const files = new Map<string, string>();
  let bytes = 0;
  return {
    files,
    add(name: string, data: Buffer) {
      if (
        !name ||
        name.length > 512 ||
        name.split("/").some((x) => !x || x === ".." || x === ".") ||
        files.has(name)
      )
        throw Error("Invalid or duplicate path");
      bytes += data.length;
      if (bytes > 12 * 1024 ** 2 || data.length > 524288 || files.size >= 2500)
        throw Error(
          "Project limit exceeded (2500 files, 12 MiB source, 512 KiB/file)",
        );
      files.set(name, data.toString("utf8").replace(/^\uFEFF/, ""));
    },
  };
}
const skip =
  /(^|\/)(\.|node_modules\/|dist\/|vendor\/|build\/|coverage\/|out\/|target\/|__generated__\/)/;
const accept = (p: string) =>
  !skip.test(p) &&
  !/\.(min|generated|d)\.[jt]sx?$/i.test(p) &&
  adapter.discover(p);
export async function folder(root: string) {
  const c = collect();
  async function visit(dir: string) {
    for (const item of await fs.readdir(path.join(root, dir), {
      withFileTypes: true,
    })) {
      const name = dir + item.name;
      if (item.isDirectory() && !skip.test(name + "/")) await visit(name + "/");
      if (item.isFile() && accept(name)) {
        const file = path.join(root, name);
        if ((await fs.stat(file)).size > 524288)
          throw Error("Oversized file " + name);
        c.add(name, await fs.readFile(file));
      }
    }
  }
  await visit("");
  return c.files;
}
export function archive(buffer: Buffer) {
  return new Promise<Map<string, string>>((resolve, reject) =>
    yauzl.fromBuffer(
      buffer,
      { lazyEntries: true, strictFileNames: true },
      (error, zip) => {
        if (error) return reject(error);
        const c = collect();
        function fail(err: unknown) {
          zip.close();
          reject(err);
        }
        if (zip.entryCount > 30000)
          return fail(Error("Too many archive entries"));
        zip
          .on("error", fail)
          .on("end", () => resolve(c.files))
          .on("entry", (entry: yauzl.Entry) => {
            if (!accept(entry.fileName)) return zip.readEntry();
            if (entry.uncompressedSize > 524288 || entry.isEncrypted())
              return fail(Error("Large or encrypted source entry"));
            zip.openReadStream(entry, (err, stream) => {
              if (err) return fail(err);
              const chunks: Buffer[] = [];
              let size = 0;
              stream
                .on("error", fail)
                .on("data", (data) => {
                  size += data.length;
                  if (size > 524288)
                    return stream.destroy(Error("Oversized source file"));
                  chunks.push(data);
                })
                .on("end", () => {
                  try {
                    c.add(entry.fileName, Buffer.concat(chunks));
                    zip.readEntry();
                  } catch (e) {
                    fail(e);
                  }
                });
            });
          });
        zip.readEntry();
      },
    ),
  );
}
