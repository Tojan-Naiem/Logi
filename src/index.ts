import { app } from "./app.js";
import { ensurePartition } from "./jobs/partition.job.js";

async function start() {
    await ensurePartition(30);

    app.listen({
        port: 8080,
        host: "0.0.0.0"
    }, () => {
        console.log("Server running");
    });
}

start().catch((err) => {
    console.error(err);
    process.exit(1);
});