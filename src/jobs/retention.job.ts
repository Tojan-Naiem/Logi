import { sql } from "drizzle-orm";
import { db } from "../db/index.js";

export function validateRetentionDays() {
  const retentionDays = Number(process.env.LOG_RETENTION_DAYS ?? "30");
  if (!Number.isInteger(retentionDays) || retentionDays <= 0) {
    throw new Error("LOG_RETENTION_DAYS must be a positive integer");
  }
  return retentionDays;
}
export async function ensureRetention() {
  const retentionDays = validateRetentionDays();
  await runRetentionCleanup(retentionDays);
}

async function runRetentionCleanup(retentionDays: number) {
  const cutoff = new Date();
  cutoff.setUTCHours(0, 0, 0, 0);
  cutoff.setUTCDate(cutoff.getUTCDate() - retentionDays);
  await dropExpiredPartitions(cutoff);
  await db.execute(
    sql`DELETE FROM logs_minutely
            WHERE bucket_start < ${cutoff.toISOString()}`,
  );
  await db.execute(
    sql`DELETE FROM logs_default
      WHERE timestamp < ${cutoff.toISOString()}`,
  );
}

function partitionDate(name: string): Date | null {
  const match = /^logs_(\d{4})_(\d{2})_(\d{2})$/.exec(name);

  if (!match) return null;

  const [, year, month, day] = match;

  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
}

async function dropExpiredPartitions(cutoff: Date) {
  const partitions = await db.execute(
    sql`
        SELECT child.relname AS partition_name
        FROM pg_inherits
        JOIN pg_class parent 
           ON pg_inherits.inhparent=parent.oid
        JOIN pg_class child
           ON pg_inherits.inhrelid=child.oid
        WHERE parent.relname='logs'
        
        `,
  );
  for (const row of partitions) {
    const partition_name = String(row.partition_name);
    const start = partitionDate(partition_name);
    if (!start) continue;
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1);
    if (end <= cutoff) {
      await db.execute(
        sql`
                DROP TABLE IF EXISTS ${sql.identifier(partition_name)}
                `,
      );
    }
  }
}
