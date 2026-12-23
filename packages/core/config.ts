import { resolve } from "node:path";
export function config(env: NodeJS.ProcessEnv) {
  const port = Number(env.PORT || 4317);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error("PORT must be an integer between 1 and 65535");
  return {
    port,
    dir: resolve(env.DATA_DIR || ".repomind"),
    chat: env.CHAT_MODEL?.trim() || "",
    embed: env.EMBED_MODEL?.trim() || "",
  };
}
export const settings = config(process.env);
