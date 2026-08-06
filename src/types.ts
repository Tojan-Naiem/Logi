import z from "zod";
import { aggregateLogsSchema, logsQuerySchema } from "./schemas/log.schema.js";


export type RejectedLog = {
  index: number;
  reason: string;
};

//controller=>service
export type LogsQuery =
  z.infer<typeof logsQuerySchema> & {
    attributes?: Record<string,string>;
  };

// data that used after convert cursor
export interface LogQueryParams {
  service?: string;
  level?: "debug" | "info" | "warn" | "error";
  since?: Date;
  until?: Date;
  q?: string;
  limit: number;

  attributes?: Record<string,string>;

  cursor?: {
    timestamp: Date;
    id: number;
  };
}
export type AggregateLogsParams =
  z.infer<typeof aggregateLogsSchema> & {
    attributes?: Record<string, string>;
  };