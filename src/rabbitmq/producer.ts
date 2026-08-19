import { InsertLogType } from "../types.js";
import {
  getProducerChannel,
  LOGS_EXCHANGE,
  LOGS_ROUTING_KEY,
} from "./connnection.js";

const MAX_PUBLISH_BATCH_LOGS = 1_500;
const MAX_PUBLISH_WAIT_MS = 10;

type PendingPublish = {
  logs: InsertLogType[];
  resolve: () => void;
  reject: (error: unknown) => void;
};

let pendingPublishes: PendingPublish[] = [];
let pendingLogCount = 0;
let publishTimer: NodeJS.Timeout | undefined;

export async function publishLogs(logs: InsertLogType[]) {
  return new Promise<void>((resolve, reject) => {
    if (
      pendingLogCount > 0 &&
      pendingLogCount + logs.length > MAX_PUBLISH_BATCH_LOGS
    ) {
      flushPendingPublishes();
    }

    pendingPublishes.push({ logs, resolve, reject });
    pendingLogCount += logs.length;

    if (pendingLogCount >= MAX_PUBLISH_BATCH_LOGS) {
      flushPendingPublishes();
    } else if (!publishTimer) {
      publishTimer = setTimeout(flushPendingPublishes, MAX_PUBLISH_WAIT_MS);
    }
  });
}

function flushPendingPublishes() {
  if (pendingPublishes.length === 0) return;

  const publishes = pendingPublishes;
  const combinedLogs = publishes.flatMap((publish) => publish.logs);

  pendingPublishes = [];
  pendingLogCount = 0;

  if (publishTimer) {
    clearTimeout(publishTimer);
    publishTimer = undefined;
  }

  try {
    const channel = getProducerChannel();
    const buffer = Buffer.from(JSON.stringify(combinedLogs));

    channel.publish(
      LOGS_EXCHANGE,
      LOGS_ROUTING_KEY,
      buffer,
      { persistent: true, contentType: "application/json" },
      (error) => {
        for (const publish of publishes) {
          if (error) publish.reject(error);
          else publish.resolve();
        }
      },
    );
  } catch (error) {
    for (const publish of publishes) publish.reject(error);
  }
}
