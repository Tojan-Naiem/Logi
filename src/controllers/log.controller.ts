import { Request, Response } from "express";
import {
  getLogBatch,
  validateAggregateQuery,
  validateLog,
  validateLogsQuery,
} from "../validation/log.validation.js";
import { InsertLogType, RejectedLog } from "../types.js";
import { aggregateLogs, getLogs } from "../services/log.service.js";
import { parseAttributes } from "../utils/log-query.js";
import { logBuffer, LogBufferFullError } from "../services/log-buffer.js";

export async function createLogs(req: Request, res: Response) {
  const batch = getLogBatch(req.body);

  if (!batch) {
    return res.status(400).json({
      error: "Invalid request structure",
    });
  }

  const accepted: InsertLogType[] = [];
  const rejected: RejectedLog[] = [];
  const now = Date.now();

  batch.forEach((log, index) => {
    const result = validateLog(log, now);

    if (!result.success) {
      rejected.push({
        index,
        reason: result.error,
      });
    } else {
      accepted.push(result.data);
    }
  });

  if (accepted.length === 0) {
    return res.status(400).json({
      accepted: 0,
      rejected,
    });
  }

  try {
    await logBuffer.add(accepted);
  } catch (error) {
    if (!(error instanceof LogBufferFullError)) {
      console.error("Failed to persist log batch:", error);
    }
    return res
      .status(503)
      .set("Retry-After", "1")
      .json({ error: "Failed to persist logs" });
  }

  return res.status(200).json({
    accepted: accepted.length,
    rejected,
  });
}

export async function getLogsController(req: Request, res: Response) {
  const result = validateLogsQuery(req.query);

  if (!result.success) {
    return res.status(400).json({
      error: result.error,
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
  const result = validateAggregateQuery(req.query);
  if (!result.success) {
    return res.status(400).json({
      error: result.error,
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
