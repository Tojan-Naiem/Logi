import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { Pool } from "pg";
import { from as copyFrom } from "pg-copy-streams";
import { config } from "../../config.js";
import type { InsertLogType } from "../../types.js";

const copyPool = new Pool({
  connectionString: config.db.url,
  max: 5,
  idleTimeoutMillis: 20_000,
  connectionTimeoutMillis: 10_000,
});

export async function copyLogs(logs: InsertLogType[]): Promise<void> {
  if (logs.length === 0) return;

  const client = await copyPool.connect();
  try {
    const copyStream = client.query(
      copyFrom(
        "COPY logs (timestamp, level, service, message, attributes) FROM STDIN",
      ),
    );

    await pipeline(Readable.from(toCopyLines(logs)), copyStream);
  } finally {
    client.release();
  }
}

function* toCopyLines(logs: InsertLogType[]): Generator<string> {
  for (const log of logs) {
    const attributes = log.attributes
      ? escapeCopyText(JSON.stringify(log.attributes))
      : "\\N";

    yield [
      escapeCopyText(log.timestamp),
      log.level,
      escapeCopyText(log.service),
      escapeCopyText(log.message),
      attributes,
    ].join("\t") + "\n";
  }
}

function escapeCopyText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\t/g, "\\t")
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r");
}
