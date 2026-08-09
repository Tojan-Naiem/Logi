import express from "express";
import { ensurePartition } from "./jobs/partition.job.js";
import postgres from "postgres";
import { config } from "./config.js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { drizzle } from "drizzle-orm/postgres-js";
import { logRouter } from "./routes/log.routes.js";
import { middlewareLogResponses } from "./middleware.js";
import { connectRabbitMQ } from "./rabbitmq/connnection.js";

async function main() {
  let isReady = false;
  const migrationClient = postgres(config.db.url, { max: 1 });
  await migrate(drizzle(migrationClient), config.db.migrationConfig);
  await migrationClient.end();
  const app = express();
  app.use(express.json());
  const PORT = 8080;
  await ensurePartition(30);
  await connectRabbitMQ();
  isReady = true;
  app.get("/health", (_req, res) => {
    if (isReady) res.status(200).send("ok");
    else res.status(503).send("not ready");
  });

  app.use(middlewareLogResponses);
  app.use("/", logRouter);
  app.listen({ port: PORT, host: "0.0.0.0" }, () => {
    console.log("Server running");
  });
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
