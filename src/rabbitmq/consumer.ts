import { decode } from "@msgpack/msgpack";
import { getConsumerChannel, LOGS_QUEUE } from "./connnection.js";
import { InsertLogType } from "../types.js";
import { logBuffer } from "../services/log-buffer.js";

export async function startLogsConsumer() {
  const channel = getConsumerChannel();

  await channel.prefetch(10);
  console.log("[RabbitMQ] Batched logs worker started");

  await channel.consume(LOGS_QUEUE, async (message) => {
    if (!message) return;
    try {
      const logs = decode(message.content) as InsertLogType[];
      await logBuffer.add(logs);
      channel.ack(message);
    } catch (error) {
      console.error("[RabbitMQ] Failed to process logs:", error);
      channel.nack(message, false, true);
    }
  });
}
