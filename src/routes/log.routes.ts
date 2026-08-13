import { Router } from "express";
import {
  aggregateLogController,
  createLogs,
  getLogsController,
} from "../controllers/log.controller.js";
import { ingestionMetrics } from "../services/ingestion-metrics.js";
import { logBuffer } from "../services/log-buffer.js";

export const logRouter = Router();

logRouter.post("/logs", createLogs);
logRouter.get("/logs", getLogsController);
logRouter.get("/logs/aggregate", aggregateLogController);
logRouter.get("/metrics/ingestion", (_req, res) => {
  res.json(
    ingestionMetrics.snapshot({
      pendingRows: logBuffer.pendingCount,
      pendingRequests: logBuffer.pendingRequestCount,
    }),
  );
});
logRouter.delete("/metrics/ingestion", (_req, res) => {
  ingestionMetrics.reset();
  res.status(204).send();
});
