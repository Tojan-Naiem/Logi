import amqp, { Channel, ChannelModel, ConfirmChannel } from "amqplib";

export const LOGS_EXCHANGE = "logs_exchange";
export const LOGS_QUEUE = "logs_queue";
export const LOGS_ROUTING_KEY = "logs";

let connection: ChannelModel | undefined;
let producerChannel: ConfirmChannel | undefined;
let consumerChannel: Channel | undefined;

const RABBITMQ_URL =
  process.env.RABBITMQ_URL ?? "amqp://guest:guest@rabbitmq:5672";
const MAX_CONNECTION_ATTEMPTS = 30;
const INITIAL_RETRY_DELAY_MS = 500;
const MAX_RETRY_DELAY_MS = 5_000;

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function connectRabbitMQ() {
  if (connection && producerChannel && consumerChannel) return;

  for (let attempt = 1; attempt <= MAX_CONNECTION_ATTEMPTS; attempt += 1) {
    let pendingConnection: ChannelModel | undefined;

    try {
      pendingConnection = await amqp.connect(RABBITMQ_URL);
      const pendingProducerChannel =
        await pendingConnection.createConfirmChannel();
      const pendingConsumerChannel = await pendingConnection.createChannel();

      await pendingProducerChannel.assertExchange(LOGS_EXCHANGE, "direct", {
        durable: true,
      });
      await pendingProducerChannel.assertQueue(LOGS_QUEUE, {
        durable: true,
        arguments: { "x-dead-letter-exchange": "peril_dlx" },
      });
      await pendingProducerChannel.bindQueue(
        LOGS_QUEUE,
        LOGS_EXCHANGE,
        LOGS_ROUTING_KEY,
      );

      connection = pendingConnection;
      producerChannel = pendingProducerChannel;
      consumerChannel = pendingConsumerChannel;
      console.log("[RabbitMQ] Connected");
      return;
    } catch (error) {
      await pendingConnection?.close().catch(() => undefined);

      if (attempt === MAX_CONNECTION_ATTEMPTS) throw error;

      const retryDelay = Math.min(
        INITIAL_RETRY_DELAY_MS * 2 ** (attempt - 1),
        MAX_RETRY_DELAY_MS,
      );
      console.warn(
        `[RabbitMQ] Connection attempt ${attempt}/${MAX_CONNECTION_ATTEMPTS} failed; retrying in ${retryDelay}ms`,
      );
      await wait(retryDelay);
    }
  }
}

export function getProducerChannel(): ConfirmChannel {
  if (!producerChannel) throw new Error("RabbitMQ producer is not connected");
  return producerChannel;
}

export function getConsumerChannel(): Channel {
  if (!consumerChannel) throw new Error("RabbitMQ consumer is not connected");
  return consumerChannel;
}
