import express from "express";
import { ensurePartition } from "./jobs/partition.job.js";
import postgres from "postgres";
import { config } from "./config.js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { drizzle } from "drizzle-orm/postgres-js";
import { ingestionRouter, queryRouter } from "./routes/log.routes.js";
import { connectRabbitMQ } from "./rabbitmq/connnection.js";
import { fileURLToPath } from "node:url";
import {
  startPartitionScheduler,
  startRetentionScheduler,
} from "./jobs/scheduler.js";
import {
  ensureRetention,
  validateRetentionDays,
} from "./jobs/retention.job.js";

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
    await ensurePartition(30);
    void ensureRetention().catch((error) => {
      console.error("Initial retention cleanup failed:", error);
    });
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

  app.get("/health", (_req, res) => res.status(200).send("ok"));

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
