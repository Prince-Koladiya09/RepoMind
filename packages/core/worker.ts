import { parentPort, workerData } from "node:worker_threads";
import { index } from "./indexer.ts";
const port = parentPort!;
async function run(input: typeof workerData) {
  try {
    const id = await index(input, (status) => port.postMessage({ status }));
    port.postMessage({ id });
  } catch (error) {
    port.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
port.on("message", run);
void run(workerData);
