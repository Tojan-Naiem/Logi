import { connectRabbitMQ } from "../rabbitmq/connnection.js";
import { startLogsConsumer } from "../rabbitmq/consumer.js";

async function main(){
    await connectRabbitMQ();
    await startLogsConsumer();
    console.log("[Worker] Running");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});