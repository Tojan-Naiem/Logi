import { db } from "../index.js";
import { logs, logsMinutely } from "../schema.js";
import {
  AggregateLogsParams,
  InsertLogType,
  LogQueryParams,
} from "../../types.js";
import {
  and,
  desc,
  eq,
  gte,
  ilike,
  lt,
  sql,
} from "drizzle-orm";

export async function InsertLog(logsArray: InsertLogType[]) {
  await db.insert(logs).values(
    logsArray.map((log) => ({
      ...log,
      timestamp: new Date(log.timestamp),
    })),
  );
}

export async function findLogs(params: LogQueryParams) {
  const conditions = [];

  if (params.service) {
    conditions.push(eq(logs.service, params.service));
  }

  if (params.level) {
    conditions.push(eq(logs.level, params.level));
  }

  if (params.since) {
    conditions.push(gte(logs.timestamp, params.since));
  }

  if (params.until) {
    conditions.push(lt(logs.timestamp, params.until));
  }

  if (params.q) {
    conditions.push(ilike(logs.message, `%${params.q}%`));
  }

  for (const [key, value] of Object.entries(params.attributes ?? {})) {
    conditions.push(
      sql`${logs.attributes} ->> ${key} = ${value}`,
    );
  }

  if (params.cursor) {
    conditions.push(
      sql`(${logs.timestamp}, ${logs.id}) < (${params.cursor.timestamp}, ${params.cursor.id})`,
    );
  }

  return db
    .select()
    .from(logs)
    .where(
      conditions.length
        ? and(...conditions)
        : undefined,
    )
    .orderBy(
      desc(logs.timestamp),
      desc(logs.id),
    )
    .limit(params.limit + 1);
}

export async function aggregateLogsQuery(
  params: AggregateLogsParams,
) {
  const usePreAggregation =
  !params.q &&
  Object.keys(params.attributes ?? {}).length === 0;

if (!usePreAggregation) {
  return aggregateLogsFromRaw(params);
}
  const intervals: Record<
    AggregateLogsParams["bucket"],
    string
  > = {
    "1m": "1 minute",
    "5m": "5 minutes",
    "1h": "1 hour",
    "1d": "1 day",
  };

  const interval = intervals[params.bucket];

  const bucket = sql<Date>`
    date_bin(
      ${sql.raw(`INTERVAL '${interval}'`)},
      ${logsMinutely.bucketStart},
      TIMESTAMP '1970-01-01'
    )
  `;

  const conditions = [
    gte(logsMinutely.bucketStart, params.since),
    lt(logsMinutely.bucketStart, params.until),
  ];

  if (params.service) {
    conditions.push(
      eq(logsMinutely.service, params.service),
    );
  }

  if (params.level) {
    conditions.push(
      eq(logsMinutely.level, params.level),
    );
  }

  if (params.group_by === "service") {
    return db
      .select({
        start: bucket,
        group: logsMinutely.service,
        count: sql<number>`sum(${logsMinutely.count})`,
      })
      .from(logsMinutely)
      .where(and(...conditions))
      .groupBy(
        bucket,
        logsMinutely.service,
      )
      .orderBy(bucket);
  }

  if (params.group_by === "level") {
    return db
      .select({
        start: bucket,
        group: logsMinutely.level,
        count: sql<number>`sum(${logsMinutely.count})`,
      })
      .from(logsMinutely)
      .where(and(...conditions))
      .groupBy(
        bucket,
        logsMinutely.level,
      )
      .orderBy(bucket);
  }

  return db
    .select({
      start: bucket,
      count: sql<number>`sum(${logsMinutely.count})`,
    })
    .from(logsMinutely)
    .where(and(...conditions))
    .groupBy(bucket)
    .orderBy(bucket);
}

async function aggregateLogsFromRaw(
  params: AggregateLogsParams,
) {
  const conditions = [
    gte(logs.timestamp, params.since),
    lt(logs.timestamp, params.until),
  ];

  if (params.service) {
    conditions.push(
      eq(logs.service, params.service),
    );
  }

  if (params.level) {
    conditions.push(
      eq(logs.level, params.level),
    );
  }

  if (params.q) {
    conditions.push(
      ilike(logs.message, `%${params.q}%`),
    );
  }

  for (const [key, value] of Object.entries(
    params.attributes ?? {},
  )) {
    conditions.push(
      sql`${logs.attributes} ->> ${key} = ${value}`,
    );
  }

  const interval = {
    "1m": "1 minute",
    "5m": "5 minutes",
    "1h": "1 hour",
    "1d": "1 day",
  }[params.bucket];

  const bucket = sql<Date>`
    date_bin(
      ${interval},
      ${logs.timestamp},
      TIMESTAMP '1970-01-01'
    )
  `;

  if (params.group_by === "service") {
    return db
      .select({
        start: bucket,
        group: logs.service,
        count: sql<number>`count(*)`,
      })
      .from(logs)
      .where(and(...conditions))
      .groupBy(sql`1, 2`)
      .orderBy(sql`1`);
  }

  if (params.group_by === "level") {
    return db
      .select({
        start: bucket,
        group: logs.level,
        count: sql<number>`count(*)`,
      })
      .from(logs)
      .where(and(...conditions))
      .groupBy(sql`1, 2`)
      .orderBy(sql`1`);
  }

  return db
    .select({
      start: bucket,
      count: sql<number>`count(*)`,
    })
    .from(logs)
    .where(and(...conditions))
    .groupBy(sql`1`)
    .orderBy(sql`1`);
}