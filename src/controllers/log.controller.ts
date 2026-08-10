import { Request, Response } from "express";
import z from "zod";
import {
  aggregateLogsSchema,
  logSchema,
  logsQuerySchema,
} from "../schemas/log.schema.js";
import { InsertLogType, RejectedLog } from "../types.js";
import { InsertLog } from "../db/queries/log.js";
import { aggregateLogs, getLogs } from "../services/log.service.js";
import { parseAttributes } from "../utils/log-query.js";
import { publishLogs } from "../rabbitmq/producer.js";

export async function createLogs(req: Request, res: Response) {
  const batchResult = z
    .object({
      logs: z.array(z.unknown()),
    })
    .safeParse(req.body);

  if (!batchResult.success) {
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
    return res.status(400).json({
      accepted: 0,
      rejected,
    });
  }

  await publishLogs(accepted);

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
