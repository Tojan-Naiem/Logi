import { aggregateLogsQuery, findLogs } from "../db/queries/log.js";
import { AggregateLogsParams, LogQueryParams, LogsQuery } from "../types.js";
import { decodeCursor, encodeCursor } from "../utils/cursor.js";

export async function getLogs(query: LogsQuery) {
  const params: LogQueryParams = {
    ...query,
    limit: query.limit ?? 100,

    cursor: query.cursor ? decodeCursor(query.cursor) : undefined,
  };

  const rows = await findLogs(params);
  const hasMore = rows.length > params.limit;

  const logs = hasMore ? rows.slice(0, params.limit) : rows;

  const nextCursor = hasMore
    ? encodeCursor({
        timestamp: logs[logs.length - 1].timestamp,
        id: logs[logs.length - 1].id,
      })
    : null;

  return {
    logs,
    next_cursor: nextCursor,
  };
}

export async function aggregateLogs(params: AggregateLogsParams) {
  const rows = await aggregateLogsQuery(params);

  return {
    buckets: rows.map((row) => ({
      start: new Date(row.start).toISOString(),
      group: "group" in row ? row.group : null,
      count: Number(row.count),
    })),
  };
}
