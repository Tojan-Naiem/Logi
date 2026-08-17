export type LogLevel = "debug" | "info" | "warn" | "error";
export type LogAttributeValue = string | number | boolean;

export interface InsertLogType {
  timestamp: string;
  level: LogLevel;
  service: string;
  message: string;
  attributes?: Record<string, LogAttributeValue>;
}

export type RejectedLog = {
  index: number;
  reason: string;
};

//controller=>service
export interface LogsQuery {
  service?: string;
  level?: LogLevel;
  since?: Date;
  until?: Date;
  q?: string;
  limit: number;
  cursor?: string;
  attributes?: Record<string, string>;
}

// data that used after convert cursor
export interface LogQueryParams {
  service?: string;
  level?: LogLevel;
  since?: Date;
  until?: Date;
  q?: string;
  limit: number;

  attributes?: Record<string, string>;

  cursor?: {
    timestamp: Date;
    id: number;
  };
}
export interface AggregateLogsParams {
  service?: string;
  level?: LogLevel;
  q?: string;
  since: Date;
  until: Date;
  bucket: "1m" | "5m" | "1h" | "1d";
  group_by?: "service" | "level";
  attributes?: Record<string, string>;
}
