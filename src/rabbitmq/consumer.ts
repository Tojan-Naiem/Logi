import { getConsumerChannel, LOGS_QUEUE } from "./connnection.js";
import { InsertLogType } from "../types.js";
import { copyLogs } from "../db/queries/copyLogs.js";

export async function startLogsConsumer() {
  const channel = getConsumerChannel();

  await channel.prefetch(5);

  await channel.consume(LOGS_QUEUE, async (message) => {
    if (!message) return;
    try {
      const logs = JSON.parse(
        message.content.toString("utf8"),
      ) as InsertLogType[];
      await copyLogs(logs);
      channel.ack(message);
    } catch {
      channel.nack(message, false, true);
    }
  });
}
