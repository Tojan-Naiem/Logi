import cron from "node-cron";
import { ensurePartition } from "./partition.job.js";

export function startPartitionScheduler() {
  cron.schedule("0 3 * * *", async () => {
    await ensurePartition(30);
  });
}
