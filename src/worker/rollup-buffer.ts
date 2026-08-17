import { sql } from "drizzle-orm";

import { db } from "../db/index.js";
import { logsMinutely } from "../db/schema.js";
import type { InsertLogType } from "../types.js";

const ROLLUP_FLUSH_INTERVAL_MS = 2_000;

type RollupCount = {
  bucketStart: Date;
  service: string;
  level: InsertLogType["level"];
  count: number;
};

let pendingRollups = new Map<string, RollupCount>();
let flushPromise: Promise<void> | undefined;
let flushTimer: NodeJS.Timeout | undefined;

function rollupKey(bucketStart: Date, service: string, level: string) {
  return `${bucketStart.toISOString()}\u0000${service}\u0000${level}`;
}

export function addRollupCounts(logs: InsertLogType[]) {
  for (const log of logs) {
    const bucketStart = new Date(log.timestamp);
    bucketStart.setUTCSeconds(0, 0);
    const key = rollupKey(bucketStart, log.service, log.level);
    const existing = pendingRollups.get(key);

    if (existing) existing.count += 1;
    else {
      pendingRollups.set(key, {
        bucketStart,
        service: log.service,
        level: log.level,
        count: 1,
      });
    }
  }
}

function restoreFailedRollups(failed: Map<string, RollupCount>) {
  for (const [key, rollup] of failed) {
    const current = pendingRollups.get(key);
    if (current) current.count += rollup.count;
    else pendingRollups.set(key, rollup);
  }
}

export function flushRollups(): Promise<void> {
  if (flushPromise) return flushPromise;
  if (pendingRollups.size === 0) return Promise.resolve();

  const rollupsToFlush = pendingRollups;
  pendingRollups = new Map();

  flushPromise = (async () => {
    try {
      await db
        .insert(logsMinutely)
        .values([...rollupsToFlush.values()])
        .onConflictDoUpdate({
          target: [
            logsMinutely.bucketStart,
            logsMinutely.service,
            logsMinutely.level,
          ],
          set: {
            count: sql`${logsMinutely.count} + excluded.count`,
          },
        });
    } catch (error) {
      restoreFailedRollups(rollupsToFlush);
      throw error;
    } finally {
      flushPromise = undefined;
    }
  })();

  return flushPromise;
}

export function startRollupFlusher() {
  if (flushTimer) return;

  flushTimer = setInterval(() => {
    void flushRollups().catch((error) => {
      console.error("[Worker] Rollup flush failed:", error);
    });
  }, ROLLUP_FLUSH_INTERVAL_MS);
}

export async function stopRollupFlusher() {
  if (flushTimer) {
    clearInterval(flushTimer);
    flushTimer = undefined;
  }
  await flushRollups();
}
