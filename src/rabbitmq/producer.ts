import { encode } from "@msgpack/msgpack";
import { InsertLogType } from "../types.js";
import {
  getProducerChannel,
  LOGS_EXCHANGE,
  LOGS_ROUTING_KEY,
} from "./connnection.js";

export async function publishLogs(logs: InsertLogType[]) {
  const channel = await getProducerChannel();
  const buffer = Buffer.from(encode(logs));

  return new Promise<void>((resolve, reject) => {
    channel.publish(
      LOGS_EXCHANGE,
      LOGS_ROUTING_KEY,
      buffer,
      {
        persistent: true,
        contentType: "application/x-msgpack",
      },
      (err) => {
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      },
    );
  });
}
