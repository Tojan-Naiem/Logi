import type { InsertLogType } from "../types.js";
import { copyLogs } from "../db/queries/copyLogs.js";
import { addRollupCounts } from "../worker/rollup-buffer.js";

type PendingRequest = {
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

class LogBuffer {
  private readonly maxBatchSize = positiveInteger(
    process.env.LOG_BATCH_MAX_SIZE,
    6_000,
  );
  private readonly flushIntervalMs = positiveInteger(
    process.env.LOG_FLUSH_INTERVAL_MS,
    10,
  );
  private readonly maxPendingRows = positiveInteger(
    process.env.LOG_MAX_PENDING_ROWS,
    200_000,
  );

  private logs: InsertLogType[] = [];
  private requests: PendingRequest[] = [];
  private pendingRows = 0;
  private flushTimer: NodeJS.Timeout | undefined;
  private flushPromise: Promise<void> | undefined;

  add(logs: InsertLogType[]): Promise<void> {
    if (logs.length === 0) return Promise.resolve();
    if (this.pendingRows + logs.length > this.maxPendingRows) {
      return Promise.reject(new LogBufferFullError());
    }

    const persisted = new Promise<void>((resolve, reject) => {
      this.requests.push({ resolve, reject });
    });

    this.logs.push(...logs);
    this.pendingRows += logs.length;

    if (this.logs.length >= this.maxBatchSize) {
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
    if (this.logs.length > 0) this.triggerFlush();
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
      if (this.logs.length > 0) this.triggerFlush();
    });
  }

  private async flushLoop() {
    while (this.logs.length > 0) {
      await this.commit(this.takeSnapshot());
    }
  }

  private takeSnapshot(): BufferSnapshot {
    const snapshot = { logs: this.logs, requests: this.requests };
    this.logs = [];
    this.requests = [];
    return snapshot;
  }

  private async commit(snapshot: BufferSnapshot) {
    try {
      await copyLogs(snapshot.logs);
      addRollupCounts(snapshot.logs);
      for (const request of snapshot.requests) request.resolve();
    } catch (error) {
      for (const request of snapshot.requests) request.reject(error);
    } finally {
      this.pendingRows -= snapshot.logs.length;
    }
  }
}

export const logBuffer = new LogBuffer();
