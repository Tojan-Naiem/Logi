import { InsertLogType } from "../types.js";
import {
  getProducerChannel,
  LOGS_EXCHANGE,
  LOGS_ROUTING_KEY,
} from "./connnection.js";

export async function publishLogs(logs: InsertLogType[]) {
  const channel = getProducerChannel();
  const buffer = Buffer.from(JSON.stringify(logs));

  return new Promise<void>((resolve, reject) => {
    channel.publish(
      LOGS_EXCHANGE,
      LOGS_ROUTING_KEY,
      buffer,
      { persistent: true, contentType: "application/json" },
      (error) => (error ? reject(error) : resolve()),
    );
  });
}
