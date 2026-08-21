import { Router } from "express";
import {
  aggregateLogController,
  createLogs,
  getLogsController,
} from "../controllers/log.controller.js";
import { requireApiKey } from "../middlewares/api-key.middleware.js";

export const ingestionRouter = Router();
export const queryRouter = Router();

ingestionRouter.post("/logs", requireApiKey("ingest"), createLogs);
queryRouter.get("/logs", requireApiKey("query"), getLogsController);
queryRouter.get(
  "/logs/aggregate",
  requireApiKey("query"),
  aggregateLogController,
);
