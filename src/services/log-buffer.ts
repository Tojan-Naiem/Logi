import type { InsertLogType } from "../types.js";
import { copyLogs } from "../db/queries/copyLogs.js";
import { addRollupCounts } from "../worker/rollup-buffer.js";

type PendingRequest = {
  logs: InsertLogType[];
  resolve: () => void;
  reject: (error: unknown) => void;
};

type BufferSnapshot = {
  logs: InsertLogType[];
  requests: PendingRequest[];
};

export class LogBufferFullError extends Error {
  constructor() {
    super("Log buffer is full, retry later");
    this.name = "LogBufferFullError";
  }
}

function positiveInteger(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

type LogBufferOptions = {
  maxBatchSize?: number;
  flushIntervalMs?: number;
  maxPendingRows?: number;
  persist?: (logs: InsertLogType[]) => Promise<void>;
  afterPersist?: (logs: InsertLogType[]) => void;
};

export class LogBuffer {
  private readonly maxBatchSize: number;
  private readonly flushIntervalMs: number;
  private readonly maxPendingRows: number;
  private readonly persist: (logs: InsertLogType[]) => Promise<void>;
  private readonly afterPersist: (logs: InsertLogType[]) => void;

  private requests: PendingRequest[] = [];
  private bufferedRows = 0;
  private pendingRows = 0;
  private flushTimer: NodeJS.Timeout | undefined;
  private flushPromise: Promise<void> | undefined;

  constructor(options: LogBufferOptions = {}) {
    this.maxBatchSize =
      options.maxBatchSize ??
      positiveInteger(process.env.LOG_BATCH_MAX_SIZE, 6_000);
    this.flushIntervalMs =
      options.flushIntervalMs ??
      positiveInteger(process.env.LOG_FLUSH_INTERVAL_MS, 50);
    this.maxPendingRows =
      options.maxPendingRows ??
      positiveInteger(process.env.LOG_MAX_PENDING_ROWS, 200_000);
    this.persist = options.persist ?? copyLogs;
    this.afterPersist = options.afterPersist ?? addRollupCounts;
  }

  add(logs: InsertLogType[]): Promise<void> {
    if (logs.length === 0) return Promise.resolve();
    if (this.pendingRows + logs.length > this.maxPendingRows) {
      return Promise.reject(new LogBufferFullError());
    }

    const persisted = new Promise<void>((resolve, reject) => {
      this.requests.push({ logs, resolve, reject });
    });

    this.pendingRows += logs.length;
    this.bufferedRows += logs.length;

    if (this.bufferedRows >= this.maxBatchSize) {
      this.triggerFlush();
    } else if (!this.flushTimer) {
      this.flushTimer = setTimeout(
        () => this.triggerFlush(),
        this.flushIntervalMs,
      );
    }

    return persisted;
  }

  flush(): Promise<void> {
    if (this.requests.length > 0) this.triggerFlush();
    return this.flushPromise ?? Promise.resolve();
  }

  private triggerFlush() {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = undefined;
    }

    if (this.flushPromise) return;

    this.flushPromise = this.flushLoop().finally(() => {
      this.flushPromise = undefined;
      if (this.requests.length > 0) this.triggerFlush();
    });
  }

  private async flushLoop() {
    while (this.requests.length > 0) {
      await this.commit(this.takeSnapshot());
    }
  }

  private takeSnapshot(): BufferSnapshot {
    let requestCount = 0;
    let rowCount = 0;

    for (const request of this.requests) {
      if (
        requestCount > 0 &&
        rowCount + request.logs.length > this.maxBatchSize
      ) {
        break;
      }
      requestCount += 1;
      rowCount += request.logs.length;
    }

    const requests = this.requests.splice(0, requestCount);
    this.bufferedRows -= rowCount;
    const logs: InsertLogType[] = [];
    for (const request of requests) logs.push(...request.logs);
    return { logs, requests };
  }

  private async commit(snapshot: BufferSnapshot) {
    try {
      await this.persist(snapshot.logs);
      this.afterPersist(snapshot.logs);
      for (const request of snapshot.requests) request.resolve();
    } catch (error) {
      for (const request of snapshot.requests) request.reject(error);
    } finally {
      this.pendingRows -= snapshot.logs.length;
    }
  }
}

export const logBuffer = new LogBuffer();
