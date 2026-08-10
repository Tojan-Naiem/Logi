import { connectRabbitMQ } from "../rabbitmq/connnection.js";
import { startLogsConsumer } from "../rabbitmq/consumer.js";
import { aggregateLogsMinute } from "../db/queries/logsAggregation.js";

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

  await startLogsConsumer();

  await startAggregationWorker();

  console.log("[Worker] Running");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
