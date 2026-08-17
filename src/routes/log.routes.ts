import { Router } from "express";
import {
  aggregateLogController,
  createLogs,
  getLogsController,
} from "../controllers/log.controller.js";

export const ingestionRouter = Router();
export const queryRouter = Router();

ingestionRouter.post("/logs", createLogs);
queryRouter.get("/logs", getLogsController);
queryRouter.get("/logs/aggregate", aggregateLogController);
