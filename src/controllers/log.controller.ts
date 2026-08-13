import { Request, Response } from "express";
import z from "zod";
import {
  aggregateLogsSchema,
  logSchema,
  logsQuerySchema,
} from "../schemas/log.schema.js";
import { InsertLogType, RejectedLog } from "../types.js";
import { aggregateLogs, getLogs } from "../services/log.service.js";
import { parseAttributes } from "../utils/log-query.js";
import { logBuffer, LogBufferFullError } from "../services/log-buffer.js";
import { ingestionMetrics } from "../services/ingestion-metrics.js";
import { performance } from "node:perf_hooks";

export async function createLogs(req: Request, res: Response) {
  const requestStartedAt = performance.now();
  const batchResult = z
    .object({
      logs: z.array(z.unknown()),
    })
    .safeParse(req.body);

  if (!batchResult.success) {
    ingestionMetrics.recordRequest(performance.now() - requestStartedAt, false);
    return res.status(400).json({
      error: "Invalid request structure",
    });
  }

  const accepted: InsertLogType[] = [];
  const rejected: RejectedLog[] = [];

  batchResult.data.logs.forEach((log, index) => {
    const result = logSchema.safeParse(log);

    if (!result.success) {
      rejected.push({
        index,
        reason: result.error.issues.map((issue) => issue.message).join(", "),
      });
    } else {
      accepted.push(result.data);
    }
  });

  if (accepted.length === 0) {
    ingestionMetrics.recordRejectedRows(rejected.length);
    ingestionMetrics.recordRequest(performance.now() - requestStartedAt, false);
    return res.status(400).json({
      accepted: 0,
      rejected,
    });
  }

  try {
    await logBuffer.add(accepted);
  } catch (error) {
    ingestionMetrics.recordRequest(performance.now() - requestStartedAt, false);
    if (error instanceof LogBufferFullError) {
      ingestionMetrics.recordRejectedRows(accepted.length);
      return res.status(503).json({ error: error.message });
    }
    console.error("Failed to persist log batch:", error);
    return res.status(500).json({ error: "Failed to persist logs" });
  }

  ingestionMetrics.recordRejectedRows(rejected.length);
  ingestionMetrics.recordRequest(performance.now() - requestStartedAt, true);

  return res.status(200).json({
    accepted: accepted.length,
    rejected,
  });
}

export async function getLogsController(req: Request, res: Response) {
  const result = logsQuerySchema.safeParse(req.query);

  if (!result.success) {
    return res.status(400).json({
      error: result.error.issues[0].message,
    });
  }
  try {
    const attrs = parseAttributes(req.query);
    const logs = await getLogs({
      ...result.data,
      attributes: attrs,
    });

    return res.json(logs);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : "Invalid attributes",
    });
  }
}

export async function aggregateLogController(req: Request, res: Response) {
  const result = aggregateLogsSchema.safeParse(req.query);
  if (!result.success) {
    return res.status(400).json({
      error: result.error.issues[0].message,
    });
  }
  try {
    const attributes = parseAttributes(req.query);

    const logs = await aggregateLogs({
      ...result.data,
      attributes,
    });

    return res.json(logs);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : "Invalid attributes",
    });
  }
}
