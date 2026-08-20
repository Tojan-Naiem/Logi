import cron from "node-cron";
import { ensurePartition } from "./partition.job.js";
import { ensureRetention } from "./retention.job.js";

export function startPartitionScheduler() {
  cron.schedule("0 3 * * *", async () => {
    try {
      await ensurePartition(30);
    } catch (error) {
      console.error("Partition job failed:", error);
    }
  });
}

export function startRetentionScheduler() {
  cron.schedule("10 3 * * *", async () => {
    try {
      await ensureRetention();
    } catch (error) {
      console.error("Retention job failed:", error);
    }
  });
}
