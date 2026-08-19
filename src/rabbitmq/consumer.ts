import type { Channel, ConsumeMessage } from "amqplib";

import { getConsumerChannel, LOGS_QUEUE } from "./connnection.js";
import { InsertLogType } from "../types.js";
import { copyLogs } from "../db/queries/copyLogs.js";
import { addRollupCounts } from "../worker/rollup-buffer.js";

const MAX_BATCH_SIZE = 2_000;
const MAX_WAIT_MS = 5;

let pendingLogs: InsertLogType[] = [];
let pendingMessages: ConsumeMessage[] = [];

let flushTimer: NodeJS.Timeout | null = null;
let flushing = false;

async function flush(channel: Channel) {
  if (flushing || pendingLogs.length === 0) {
    return;
  }

  flushing = true;

  const logsToCopy = pendingLogs;
  const messagesToAck = pendingMessages;

  pendingLogs = [];
  pendingMessages = [];

  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }

  try {
    await copyLogs(logsToCopy);
    addRollupCounts(logsToCopy);

    for (const message of messagesToAck) {
      channel.ack(message);
    }
  } catch (error) {
    console.error("COPY failed:", error);

    for (const message of messagesToAck) {
      channel.nack(message, false, true);
    }
  } finally {
    flushing = false;

    if (pendingLogs.length > 0) {
      scheduleFlush(channel);
    }
  }
}

function scheduleFlush(channel: Channel) {
  if (flushTimer) return;

  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flush(channel);
  }, MAX_WAIT_MS);
}

export async function startLogsConsumer() {
  const channel = getConsumerChannel();

  await channel.prefetch(200);

  await channel.consume(LOGS_QUEUE, async (message) => {
    if (!message) return;

    try {
      const logs = JSON.parse(
        message.content.toString("utf8"),
      ) as InsertLogType[];

      pendingLogs.push(...logs);
      pendingMessages.push(message);

      if (pendingLogs.length >= MAX_BATCH_SIZE) {
        await flush(channel);
      } else {
        scheduleFlush(channel);
      }
    } catch (error) {
      console.error("Invalid RabbitMQ message:", error);
      channel.nack(message, false, true);
    }
  });
}
