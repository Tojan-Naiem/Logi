import type {
  AggregateLogsParams,
  InsertLogType,
  LogAttributeValue,
  LogLevel,
  LogsQuery,
} from "../types.js";

type ValidationResult<T> =
  { success: true; data: T } | { success: false; error: string };

const LEVELS = new Set<LogLevel>(["debug", "info", "warn", "error"]);
const BUCKETS = new Set<AggregateLogsParams["bucket"]>([
  "1m",
  "5m",
  "1h",
  "1d",
]);
const GROUPS = new Set<NonNullable<AggregateLogsParams["group_by"]>>([
  "service",
  "level",
]);
const ISO_8601 =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export function getLogBatch(body: unknown): unknown[] | null {
  if (!isRecord(body) || !Array.isArray(body.logs)) return null;
  return body.logs;
}

export function validateLog(
  value: unknown,
  now = Date.now(),
): ValidationResult<InsertLogType> {
  if (!isRecord(value)) return invalid("log must be an object");

  if (typeof value.timestamp !== "string") {
    return invalid("timestamp is required and must be a string");
  }
  const timestampMs = parseIsoTimestamp(value.timestamp);
  if (timestampMs === undefined) {
    return invalid("timestamp must be a valid ISO 8601 timestamp");
  }
  if (timestampMs > now + 5 * 60_000) {
    return invalid(
      "timestamp must not be more than five minutes in the future",
    );
  }

  if (typeof value.level !== "string" || !isLogLevel(value.level)) {
    return invalid("level must be one of: debug, info, warn, error");
  }
  if (typeof value.service !== "string" || value.service.length === 0) {
    return invalid("service must be a non-empty string");
  }
  if (typeof value.message !== "string" || value.message.length === 0) {
    return invalid("message must be a non-empty string");
  }

  const attributes = validateAttributes(value.attributes);
  if (!attributes.success) return attributes;

  return {
    success: true,
    data: {
      timestamp: value.timestamp,
      level: value.level,
      service: value.service,
      message: value.message,
      ...(attributes.data === undefined ? {} : { attributes: attributes.data }),
    },
  };
}

export function validateLogsQuery(
  query: Record<string, unknown>,
): ValidationResult<LogsQuery> {
  const common = validateCommonFilters(query);
  if (!common.success) return common;

  const since = optionalDate(query.since, "since");
  if (!since.success) return since;
  const until = optionalDate(query.until, "until");
  if (!until.success) return until;
  if (since.data && until.data && until.data <= since.data) {
    return invalid("until must be later than since");
  }

  let limit = 100;
  if (query.limit !== undefined) {
    if (typeof query.limit !== "string" || !/^\d+$/.test(query.limit)) {
      return invalid("limit must be numeric");
    }
    limit = Number(query.limit);
    if (limit < 1 || limit > 1000) {
      return invalid("limit must be between 1 and 1000");
    }
  }

  const cursor = optionalString(query.cursor, "cursor");
  if (!cursor.success) return cursor;

  return {
    success: true,
    data: {
      ...common.data,
      ...(since.data ? { since: since.data } : {}),
      ...(until.data ? { until: until.data } : {}),
      limit,
      ...(cursor.data === undefined ? {} : { cursor: cursor.data }),
    },
  };
}

export function validateAggregateQuery(
  query: Record<string, unknown>,
): ValidationResult<AggregateLogsParams> {
  const common = validateCommonFilters(query);
  if (!common.success) return common;

  const since = requiredDate(query.since, "since");
  if (!since.success) return since;
  const until = requiredDate(query.until, "until");
  if (!until.success) return until;
  if (until.data <= since.data) {
    return invalid("until must be later than since");
  }

  if (
    typeof query.bucket !== "string" ||
    !BUCKETS.has(query.bucket as AggregateLogsParams["bucket"])
  ) {
    return invalid("bucket must be one of: 1m, 5m, 1h, 1d");
  }

  let groupBy: AggregateLogsParams["group_by"];
  if (query.group_by !== undefined) {
    if (
      typeof query.group_by !== "string" ||
      !GROUPS.has(query.group_by as NonNullable<typeof groupBy>)
    ) {
      return invalid("group_by must be one of: service, level");
    }
    groupBy = query.group_by as NonNullable<typeof groupBy>;
  }

  return {
    success: true,
    data: {
      ...common.data,
      since: since.data,
      until: until.data,
      bucket: query.bucket as AggregateLogsParams["bucket"],
      ...(groupBy === undefined ? {} : { group_by: groupBy }),
    },
  };
}

function validateCommonFilters(
  query: Record<string, unknown>,
): ValidationResult<Pick<LogsQuery, "service" | "level" | "q">> {
  const service = optionalString(query.service, "service");
  if (!service.success) return service;
  const q = optionalString(query.q, "q");
  if (!q.success) return q;

  let level: LogLevel | undefined;
  if (query.level !== undefined) {
    if (typeof query.level !== "string" || !isLogLevel(query.level)) {
      return invalid("level must be one of: debug, info, warn, error");
    }
    level = query.level;
  }

  return {
    success: true,
    data: {
      ...(service.data === undefined ? {} : { service: service.data }),
      ...(level === undefined ? {} : { level }),
      ...(q.data === undefined ? {} : { q: q.data }),
    },
  };
}

function validateAttributes(
  value: unknown,
): ValidationResult<Record<string, LogAttributeValue> | undefined> {
  if (value === undefined) return { success: true, data: undefined };
  if (!isRecord(value)) return invalid("attributes must be a flat object");

  for (const attribute of Object.values(value)) {
    if (
      typeof attribute !== "string" &&
      typeof attribute !== "number" &&
      typeof attribute !== "boolean"
    ) {
      return invalid("attribute values must be strings, numbers, or booleans");
    }
  }

  return {
    success: true,
    data: value as Record<string, LogAttributeValue>,
  };
}

function requiredDate(value: unknown, name: string): ValidationResult<Date> {
  if (typeof value !== "string") {
    return invalid(`Invalid ${name} timestamp`);
  }
  const timestampMs = parseIsoTimestamp(value);
  if (timestampMs === undefined) return invalid(`Invalid ${name} timestamp`);
  return { success: true, data: new Date(timestampMs) };
}

function optionalDate(
  value: unknown,
  name: string,
): ValidationResult<Date | undefined> {
  if (value === undefined) return { success: true, data: undefined };
  return requiredDate(value, name);
}

function optionalString(
  value: unknown,
  name: string,
): ValidationResult<string | undefined> {
  if (value === undefined) return { success: true, data: undefined };
  if (typeof value !== "string") return invalid(`${name} must be a string`);
  return { success: true, data: value };
}

function parseIsoTimestamp(value: string): number | undefined {
  if (!ISO_8601.test(value)) return undefined;
  const timestampMs = Date.parse(value);
  return Number.isFinite(timestampMs) ? timestampMs : undefined;
}

function isLogLevel(value: string): value is LogLevel {
  return LEVELS.has(value as LogLevel);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(error: string): { success: false; error: string } {
  return { success: false, error };
}
