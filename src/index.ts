import express from "express";
import { ensurePartition } from "./jobs/partition.job.js";
import postgres from "postgres";
import { config } from "./config.js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { drizzle } from "drizzle-orm/postgres-js";
import { ingestionRouter, queryRouter } from "./routes/log.routes.js";
import { connectRabbitMQ, isRabbitMQReady } from "./rabbitmq/connnection.js";
import { fileURLToPath } from "node:url";
import {
  startPartitionScheduler,
  startRetentionScheduler,
} from "./jobs/scheduler.js";
import { validateRetentionDays } from "./jobs/retention.job.js";
import { errorHandler } from "./middleware.js";
import { db } from "./db/index.js";
import { sql } from "drizzle-orm";
async function isPostgresReady() {
  try {
    await db.execute(sql`SELECT 1`);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const role = process.env.APP_ROLE ?? "all";
  const handlesIngestion = role === "all" || role === "ingestion";
  const handlesQueries = role === "all" || role === "query";

  if (handlesIngestion) {
    const migrationClient = postgres(config.db.url, { max: 1 });
    await migrate(drizzle(migrationClient), config.db.migrationConfig);
    await migrationClient.end();
  }

  const app = express();

  if (handlesIngestion) {
    app.use(express.json());
    validateRetentionDays();
    await ensurePartition(0);
    startPartitionScheduler();
    startRetentionScheduler();
    await connectRabbitMQ();
    app.use("/", ingestionRouter);
  }

  if (handlesQueries) {
    app.use(
      express.static(fileURLToPath(new URL("../public", import.meta.url))),
    );
    app.use("/", queryRouter);
  }

  app.get("/health", async (_req, res) => {
    const postgresReady = await isPostgresReady();
    const rabbitmqReady = !handlesIngestion || isRabbitMQReady();

    const healthy = postgresReady && rabbitmqReady;

    res.status(healthy ? 200 : 503).json({
      status: healthy ? "healthy" : "unhealthy",
      dependencies: {
        postgres: postgresReady ? "up" : "down",
        rabbitmq: rabbitmqReady ? "up" : "down",
      },
    });
  });
  app.use(errorHandler);

  const port = Number(process.env.PORT ?? 8080);
  const server = app.listen({ port, host: "127.0.0.1" }, () => {
    console.log(`[${role}] Server running on ${port}`);
  });

  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 0;
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
