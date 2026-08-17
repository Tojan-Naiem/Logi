import { aggregateLogsMinute } from "../db/queries/logsAggregation.js";
import { connectRabbitMQ } from "../rabbitmq/connnection.js";
import { startLogsConsumer } from "../rabbitmq/consumer.js";
import {
  flushRollups,
  startRollupFlusher,
  stopRollupFlusher,
} from "./rollup-buffer.js";

function getPreviousMinute() {
  const to = new Date();

  to.setSeconds(0, 0);

  const from = new Date(to);
  from.setMinutes(from.getMinutes() - 1);

  return { from, to };
}

async function startAggregationWorker() {
  const run = async () => {
    try {
      await flushRollups();
      const { from, to } = getPreviousMinute();

      await aggregateLogsMinute(from, to);

      console.log(
        `[Worker] Aggregated ${from.toISOString()} -> ${to.toISOString()}`,
      );
    } catch (err) {
      console.error("[Worker] Aggregation failed:", err);
    }
  };

  await run();

  setInterval(run, 60_000);
}

async function main() {
  await connectRabbitMQ();
  startRollupFlusher();
  await startLogsConsumer();

  await startAggregationWorker();

  console.log("[Worker] Running");
}

async function shutdown(signal: string) {
  console.log(`[Worker] ${signal}; flushing rollups`);

  try {
    await stopRollupFlusher();
    process.exit(0);
  } catch (error) {
    console.error("[Worker] Final rollup flush failed:", error);
    process.exit(1);
  }
}

process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
