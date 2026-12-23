import { parentPort, workerData } from "node:worker_threads";
import { index } from "./indexer.ts";
const port = parentPort!;
try {
  const id = await index(workerData, (status) => port.postMessage({ status }));
  port.postMessage({ id });
} catch (error) {
  port.postMessage({
    error: error instanceof Error ? error.message : String(error),
  });
}
