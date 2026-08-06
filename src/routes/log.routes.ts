import { Router } from "express";
import { createLogs, getLogsController } from "../controllers/log.controller.js";

export const logRouter = Router();

logRouter.post("/logs", createLogs);
logRouter.get("/logs", getLogsController);