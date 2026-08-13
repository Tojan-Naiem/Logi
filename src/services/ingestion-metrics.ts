import { monitorEventLoopDelay, performance } from "node:perf_hooks";

const MAX_SAMPLES = 2_048;

class Samples {
  private values: number[] = [];

  add(value: number) {
    if (this.values.length === MAX_SAMPLES) this.values.shift();
    this.values.push(value);
  }

  clear() {
    this.values = [];
  }

  snapshot() {
    if (this.values.length === 0)
      return { count: 0, avg: 0, p50: 0, p95: 0, p99: 0, max: 0 };
    const sorted = [...this.values].sort((a, b) => a - b);
    const percentile = (value: number) =>
      sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * value) - 1)];
    return {
      count: sorted.length,
      avg: round(sorted.reduce((sum, value) => sum + value, 0) / sorted.length),
      p50: round(percentile(0.5)),
      p95: round(percentile(0.95)),
      p99: round(percentile(0.99)),
      max: round(sorted.at(-1)!),
    };
  }
}

class IngestionMetrics {
  private startedAt = performance.now();
  private readonly eventLoop = monitorEventLoopDelay({ resolution: 20 });
  private readonly bufferWaitMs = new Samples();
  private readonly poolWaitMs = new Samples();
  private readonly copyMs = new Samples();
  private readonly flushMs = new Samples();
  private readonly batchRows = new Samples();
  private readonly requestMs = new Samples();
  private committedRows = 0;
  private failedRows = 0;
  private rejectedRows = 0;
  private successfulRequests = 0;
  private failedRequests = 0;

  constructor() {
    this.eventLoop.enable();
  }

  recordFlush(values: {
    bufferWaitMs: number;
    poolWaitMs: number;
    copyMs: number;
    flushMs: number;
    rows: number;
    succeeded: boolean;
  }) {
    this.bufferWaitMs.add(values.bufferWaitMs);
    this.poolWaitMs.add(values.poolWaitMs);
    this.copyMs.add(values.copyMs);
    this.flushMs.add(values.flushMs);
    this.batchRows.add(values.rows);
    if (values.succeeded) this.committedRows += values.rows;
    else this.failedRows += values.rows;
  }

  recordRequest(durationMs: number, succeeded: boolean) {
    this.requestMs.add(durationMs);
    if (succeeded) this.successfulRequests += 1;
    else this.failedRequests += 1;
  }

  recordRejectedRows(rows: number) {
    this.rejectedRows += rows;
  }

  reset() {
    this.startedAt = performance.now();
    this.bufferWaitMs.clear();
    this.poolWaitMs.clear();
    this.copyMs.clear();
    this.flushMs.clear();
    this.batchRows.clear();
    this.requestMs.clear();
    this.committedRows = 0;
    this.failedRows = 0;
    this.rejectedRows = 0;
    this.successfulRequests = 0;
    this.failedRequests = 0;
    this.eventLoop.reset();
  }

  snapshot(buffer: { pendingRows: number; pendingRequests: number }) {
    const uptimeSeconds = (performance.now() - this.startedAt) / 1_000;
    return {
      uptimeSeconds: round(uptimeSeconds),
      throughput: {
        committedRows: this.committedRows,
        committedRowsPerSecond: round(this.committedRows / uptimeSeconds),
        failedRows: this.failedRows,
        rejectedRows: this.rejectedRows,
        successfulRequests: this.successfulRequests,
        failedRequests: this.failedRequests,
      },
      buffer,
      latencyMs: {
        request: this.requestMs.snapshot(),
        bufferWait: this.bufferWaitMs.snapshot(),
        poolWait: this.poolWaitMs.snapshot(),
        copy: this.copyMs.snapshot(),
        flush: this.flushMs.snapshot(),
      },
      batches: { rows: this.batchRows.snapshot() },
      eventLoopDelayMs: {
        mean: round(this.eventLoop.mean / 1e6),
        p95: round(this.eventLoop.percentile(95) / 1e6),
        p99: round(this.eventLoop.percentile(99) / 1e6),
        max: round(this.eventLoop.max / 1e6),
      },
    };
  }
}

function round(value: number) {
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
}

export const ingestionMetrics = new IngestionMetrics();
