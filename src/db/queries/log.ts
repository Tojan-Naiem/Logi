import { db } from "../index.js";
import { InsertLogType, logsBatchSchema, logSchema } from "../../schemas/log.schema.js";
import { logs } from "../schema.js";
import { LogQueryParams, LogsQuery } from "../../types.js";
import { and, eq, gte, lt, ilike, sql, desc } from "drizzle-orm";

export async function InsertLog(logsArray:InsertLogType[]){
    await db.insert(logs).values(
    logsArray.map(log => ({
      ...log,
      timestamp: new Date(log.timestamp)
    }))
  );
}

export async function findLogs(params:LogQueryParams) {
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

  for (const [key, value] of Object.entries(params.attributes??{})) {
    conditions.push(
      sql`${logs.attributes} ->> ${key} = ${value}`
    );
  }

  if (params.cursor) {
    conditions.push(
      sql`(${logs.timestamp}, ${logs.id}) < (${params.cursor.timestamp}, ${params.cursor.id})`
    );
  }

  return db
    .select()
    .from(logs)
    .where(
      conditions.length ? and(...conditions) : undefined
    )
    .orderBy(
      desc(logs.timestamp),
      desc(logs.id)
    )
    .limit(params.limit + 1);
}