import { resolve } from "node:path";
export function config(env: NodeJS.ProcessEnv) {
  const port = Number(env.PORT || 4317);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error("PORT must be an integer between 1 and 65535");
  const endpoint = new URL(env.OLLAMA_URL || "http://127.0.0.1:11434");
  if (
    !["127.0.0.1", "localhost", "[::1]"].includes(endpoint.hostname) ||
    endpoint.protocol !== "http:"
  )
    throw Error("OLLAMA_URL must be a local HTTP endpoint");
  const context = Number(env.NUM_CTX || 8192);
  if (!Number.isInteger(context) || context < 2048 || context > 131072)
    throw Error("NUM_CTX must be 2048 to 131072");
  return {
    endpoint: endpoint.origin + "/api/",
    context,
    port,
    dir: resolve(env.DATA_DIR || ".repomind"),
    chat: env.CHAT_MODEL?.trim() || "",
    embed: env.EMBED_MODEL?.trim() || "",
  };
}
export const settings = config(process.env);
