import { decode } from "@msgpack/msgpack";
import {
  connectRabbitMQ,
  getConsumerChannel,
  getProducerChannel,
  LOGS_QUEUE,
} from "./connnection.js";
import { InsertLogType } from "../types.js";
import { InsertLog } from "../db/queries/log.js";

export async function startLogsConsumer() {
  const channel = await getConsumerChannel();

  await channel.prefetch(10);
  console.log("[RabbitMQ] Logs worker started");

  await channel.consume(LOGS_QUEUE, async (message) => {
    if (!message) return;
    try {
      const logs = decode(message.content) as InsertLogType[];
      await InsertLog(logs);
      channel.ack(message);
    } catch (error) {
      console.error("[RabbitMQ] Failed to process logs:", error);

      channel.nack(message, false, true);
    }
  });
}
