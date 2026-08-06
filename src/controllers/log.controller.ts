import { Request, Response } from "express";
import z from "zod";
import {
  InsertLogType,
  logSchema,
  logsQuerySchema,
} from "../schemas/log.schema.js";
import { RejectedLog } from "../types.js";
import { InsertLog } from "../db/queries/log.js";
import { getLogs } from "../services/log.service.js";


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
        reason: result.error.issues
          .map((issue) => issue.message)
          .join(", "),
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

  await InsertLog(accepted);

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

  const attrs: Record<string, string> = {};

  for (const key in req.query) {
    if (key.startsWith("attr.")) {
      const value = req.query[key];

      if (typeof value !== "string") {
        return res.status(400).json({
          error: `Invalid attribute ${key}`,
        });
      }

      const attrName = key.slice(5);

      if (!attrName) {
        return res.status(400).json({
          error: "Attribute name cannot be empty",
        });
      }

      attrs[attrName] = value;
    }
  }

  const logs = await getLogs({
    ...result.data,
    attributes: attrs,
  });

  return res.json(logs);
}