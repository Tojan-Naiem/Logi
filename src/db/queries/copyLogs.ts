import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { Pool } from "pg";
import { from as copyFrom } from "pg-copy-streams";
import { config } from "../../config.js";
import type { InsertLogType } from "../../types.js";
import { toBinaryCopyChunks } from "./binaryCopy.js";

const copyPool = new Pool({
  connectionString: config.db.url,
  max: 1,
  idleTimeoutMillis: 20_000,
  connectionTimeoutMillis: 10_000,
});

copyPool.on("error", (error) => {
  console.error("Idle PostgreSQL COPY connection failed:", error.message);
});

export async function copyLogs(logs: InsertLogType[]): Promise<void> {
  if (logs.length === 0) return;

  const client = await copyPool.connect();
  try {
    const copyStream = client.query(
      copyFrom(
        "COPY logs (timestamp, level, service, message, attributes) FROM STDIN (FORMAT BINARY)",
      ),
    );

    await pipeline(Readable.from(toBinaryCopyChunks(logs)), copyStream);
  } finally {
    client.release();
  }
}
