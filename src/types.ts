export type InsertLog={
    timestamp:string,
    level:"debug"|"info"|"warn"|"error",
    service:string,
    message:string,
    attributes?:Record<string,string|number|boolean>
}

export type RejectedLog = {
  index: number;
  reason: string;
};

export interface LogsQuery {
  service?: string;
  level?:  "debug" | "info" | "warn" | "error";
  since?: Date;
  until?: Date;
  q?: string;
  limit?: number;
  cursor?: string;
  attributes?: Record<string,string>;
}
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