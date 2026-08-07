import { Router } from "express";
import {
  aggregateLogController,
  createLogs,
  getLogsController,
} from "../controllers/log.controller.js";

export const logRouter = Router();

logRouter.post("/logs", createLogs);
logRouter.get("/logs", getLogsController);
logRouter.get("/logs/aggregate", aggregateLogController);
