import { db } from "../index.js";
import { logs, logsMinutely } from "../schema.js";
import { and, gte, lt, sql } from "drizzle-orm";

export async function aggregateLogsMinute(
  from: Date,
  to: Date,
) {
  const bucket = sql`
    date_bin(
      INTERVAL '1 minute',
      ${logs.timestamp},
      TIMESTAMP '1970-01-01'
    )
  `.as("bucketStart");

  await db
    .insert(logsMinutely)
    .select(
      db
        .select({
          bucketStart: bucket,
          service: logs.service,
          level: logs.level,
          count: sql`count(*)`.as("count"),
        })
        .from(logs)
        .where(
          and(
            gte(logs.timestamp, from),
            lt(logs.timestamp, to),
          ),
        )
        .groupBy(
          bucket,
          logs.service,
          logs.level,
        ),
    )
    .onConflictDoUpdate({
      target: [
        logsMinutely.bucketStart,
        logsMinutely.service,
        logsMinutely.level,
      ],
      set: {
        count: sql`excluded.count`,
      },
    });
}