import amqp, { Channel, ChannelModel, ConfirmChannel } from "amqplib";

export const LOGS_EXCHANGE = "logs_exchange";
export const LOGS_QUEUE = "logs_queue";
export const LOGS_ROUTING_KEY = "logs";

let connection: ChannelModel | undefined;
const PRODUCER_CHANNEL_COUNT = 2;
let producerChannels: ConfirmChannel[] = [];
let nextProducerChannel = 0;
let consumerChannel: Channel | undefined;
let rabbitMQReady = false;

const RABBITMQ_URL =
  process.env.RABBITMQ_URL ?? "amqp://guest:guest@rabbitmq:5672";
const MAX_CONNECTION_ATTEMPTS = 6;
const INITIAL_RETRY_DELAY_MS = 500;
const MAX_RETRY_DELAY_MS = 5_000;

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function connectRabbitMQ() {
  if (
    connection &&
    producerChannels.length === PRODUCER_CHANNEL_COUNT &&
    consumerChannel
  )
    return;

  for (let attempt = 1; attempt <= MAX_CONNECTION_ATTEMPTS; attempt += 1) {
    let pendingConnection: ChannelModel | undefined;

    try {
      pendingConnection = await amqp.connect(RABBITMQ_URL);
      const pendingProducerChannels = await Promise.all(
        Array.from({ length: PRODUCER_CHANNEL_COUNT }, () =>
          pendingConnection!.createConfirmChannel(),
        ),
      );
      const pendingConsumerChannel = await pendingConnection.createChannel();
      const setupChannel = pendingProducerChannels[0];

      await setupChannel.assertExchange(LOGS_EXCHANGE, "direct", {
        durable: true,
      });
      await setupChannel.assertQueue(LOGS_QUEUE, {
        durable: true,
        arguments: { "x-dead-letter-exchange": "peril_dlx" },
      });
      await setupChannel.bindQueue(LOGS_QUEUE, LOGS_EXCHANGE, LOGS_ROUTING_KEY);

      pendingConnection.once("close", () => {
        rabbitMQReady = false;
      });
      pendingConnection.on("error", () => {
        rabbitMQReady = false;
      });
      for (const channel of [
        ...pendingProducerChannels,
        pendingConsumerChannel,
      ]) {
        channel.once("close", () => {
          rabbitMQReady = false;
        });
      }

      connection = pendingConnection;
      producerChannels = pendingProducerChannels;
      nextProducerChannel = 0;
      consumerChannel = pendingConsumerChannel;
      rabbitMQReady = true;
      return;
    } catch (error) {
      await pendingConnection?.close().catch(() => undefined);

      console.error(
        `[RabbitMQ] Connection attempt ${attempt}/${MAX_CONNECTION_ATTEMPTS} failed:`,
        error,
      );

      if (attempt === MAX_CONNECTION_ATTEMPTS) throw error;

      const retryDelay = Math.min(
        INITIAL_RETRY_DELAY_MS * 2 ** (attempt - 1),
        MAX_RETRY_DELAY_MS,
      );
      await wait(retryDelay);
    }
  }
}

export function isRabbitMQReady(): boolean {
  return rabbitMQReady;
}

export function getProducerChannel(): ConfirmChannel {
  if (producerChannels.length === 0)
    throw new Error("RabbitMQ producer is not connected");

  const channel = producerChannels[nextProducerChannel];
  nextProducerChannel = (nextProducerChannel + 1) % producerChannels.length;
  return channel;
}

export function getConsumerChannel(): Channel {
  if (!consumerChannel) throw new Error("RabbitMQ consumer is not connected");
  return consumerChannel;
}
