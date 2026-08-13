import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { Pool, PoolClient } from "pg";
import { from as copyFrom } from "pg-copy-streams";
import { config } from "../config.js";
import type { InsertLogType } from "../types.js";
import { ingestionMetrics } from "./ingestion-metrics.js";

interface PendingRequest {
  requestId: string;
  entryCount: number;
  queuedAt: number;
  resolve: () => void;
  reject: (error: Error) => void;
}

interface BufferSnapshot {
  rows: InsertLogType[];
  requests: PendingRequest[];
}

export interface LogBufferOptions {
  pool: Pool;
  maxBatchSize?: number;
  flushIntervalMs?: number;
  maxPendingRows?: number;
}

export class LogBufferFullError extends Error {
  constructor() {
    super("Log buffer is full, backpressure in effect");
    this.name = "LogBufferFullError";
  }
}

/**
 * Combines validated rows from concurrent requests into PostgreSQL COPY
 * operations. Each add() promise resolves only after its COPY has completed.
 */
export class LogBuffer {
  private readonly pool: Pool;
  private readonly maxBatchSize: number;
  private readonly flushIntervalMs: number;
  private readonly maxPendingRows: number;

  private rows: InsertLogType[] = [];
  private requests: PendingRequest[] = [];
  private flushTimer: NodeJS.Timeout | null = null;
  private flushInFlight: Promise<void> | null = null;

  constructor(options: LogBufferOptions) {
    this.pool = options.pool;
    this.maxBatchSize = options.maxBatchSize ?? 4_000;
    this.flushIntervalMs = options.flushIntervalMs ?? 30;
    this.maxPendingRows = options.maxPendingRows ?? 20_000;
  }

  async add(entries: InsertLogType[]): Promise<void> {
    if (entries.length === 0) return;

    if (this.rows.length + entries.length > this.maxPendingRows) {
      throw new LogBufferFullError();
    }

    const done = new Promise<void>((resolve, reject) => {
      this.requests.push({
        requestId: randomUUID(),
        entryCount: entries.length,
        queuedAt: performance.now(),
        resolve,
        reject,
      });
    });

    this.rows.push(...entries);

    if (this.rows.length >= this.maxBatchSize) {
      this.triggerFlush();
    } else if (!this.flushTimer) {
      this.flushTimer = setTimeout(
        () => this.triggerFlush(),
        this.flushIntervalMs,
      );
    }

    return done;
  }

  get pendingCount(): number {
    return this.rows.length;
  }

  get pendingRequestCount(): number {
    return this.requests.length;
  }

  private triggerFlush(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }

    if (!this.flushInFlight) {
      this.flushInFlight = this.flushLoop().finally(() => {
        this.flushInFlight = null;
        // Cover rows added in the narrow window where the loop finished but
        // its promise had not yet settled.
        if (this.rows.length > 0) this.triggerFlush();
      });
    }
  }

  private async flushLoop(): Promise<void> {
    while (this.rows.length > 0) {
      await this.commitSnapshot(this.takeSnapshot());
    }
  }

  private takeSnapshot(): BufferSnapshot {
    const snapshot = { rows: this.rows, requests: this.requests };
    this.rows = [];
    this.requests = [];
    return snapshot;
  }

  private async commitSnapshot(snapshot: BufferSnapshot): Promise<void> {
    const flushStartedAt = performance.now();
    const oldestQueuedAt = Math.min(
      ...snapshot.requests.map((request) => request.queuedAt),
    );
    const poolStartedAt = performance.now();
    let client: PoolClient | undefined;
    let poolWaitMs = 0;
    let copyMs = 0;
    let succeeded = false;
    let copyStartedAt = 0;
    try {
      client = await this.pool.connect();
      poolWaitMs = performance.now() - poolStartedAt;
      copyStartedAt = performance.now();
      await this.copyIn(client, snapshot.rows);
      copyMs = performance.now() - copyStartedAt;
      succeeded = true;
      snapshot.requests.forEach((request) => request.resolve());
    } catch (error) {
      poolWaitMs = performance.now() - poolStartedAt;
      if (copyStartedAt > 0) copyMs = performance.now() - copyStartedAt;
      const reason = error instanceof Error ? error : new Error(String(error));
      snapshot.requests.forEach((request) => request.reject(reason));
    } finally {
      client?.release();
      ingestionMetrics.recordFlush({
        bufferWaitMs: flushStartedAt - oldestQueuedAt,
        poolWaitMs,
        copyMs,
        flushMs: performance.now() - flushStartedAt,
        rows: snapshot.rows.length,
        succeeded,
      });
    }
  }

  private async copyIn(client: PoolClient, rows: InsertLogType[]) {
    const copyStream = client.query(
      copyFrom(
        "COPY logs (timestamp, level, service, message, attributes) FROM STDIN",
      ),
    );
    await pipeline(Readable.from(rowsToCopyLines(rows)), copyStream);
  }
}

function* rowsToCopyLines(rows: InsertLogType[]): Generator<string> {
  for (const row of rows) {
    const attributes = row.attributes
      ? escapeCopyText(JSON.stringify(row.attributes))
      : "\\N";
    yield `${row.timestamp}\t${row.level}\t${escapeCopyText(row.service)}\t${escapeCopyText(row.message)}\t${attributes}\n`;
  }
}

function escapeCopyText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\t/g, "\\t")
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r");
}

function positiveInteger(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const copyPool = new Pool({
  connectionString: config.db.url,
  max: positiveInteger(process.env.LOG_COPY_POOL_SIZE, 5),
});

export const logBuffer = new LogBuffer({
  pool: copyPool,
  maxBatchSize: positiveInteger(process.env.LOG_BATCH_MAX_SIZE, 4_000),
  flushIntervalMs: positiveInteger(process.env.LOG_FLUSH_INTERVAL_MS, 30),
  maxPendingRows: positiveInteger(process.env.LOG_MAX_PENDING_ROWS, 20_000),
});
