import amqp, { Channel, ChannelModel, ConfirmChannel } from "amqplib";

export const LOGS_EXCHANGE = "logs_exchange";
export const LOGS_QUEUE = "logs_queue";
export const LOGS_ROUTING_KEY = "logs";

let connection: ChannelModel | undefined;
let producerChannel: ConfirmChannel | undefined;
let consumerChannel: Channel | undefined;

const RABBITMQ_URL =
  process.env.RABBITMQ_URL ?? "amqp://guest:guest@localhost:5672";

export async function connectRabbitMQ() {
  if (connection && producerChannel && consumerChannel) {
    return;
  }
  connection = await amqp.connect(RABBITMQ_URL);
  producerChannel = await connection.createConfirmChannel();
  consumerChannel = await connection.createChannel();

  await producerChannel.assertExchange(LOGS_EXCHANGE, "direct", {
    durable: true,
  });

  await producerChannel.assertQueue(LOGS_QUEUE, {
    durable: true,
    arguments: {
      "x-dead-letter-exchange": "peril_dlx",
    },
  });
  await producerChannel.bindQueue(LOGS_QUEUE, LOGS_EXCHANGE, LOGS_ROUTING_KEY);
  console.log("[RabbitMQ] Connected");
}

export function getProducerChannel(): ConfirmChannel {
  if (!producerChannel) {
    throw new Error("RabbitMQ producer is not connected");
  }
  return producerChannel;
}

export function getConsumerChannel(): Channel {
  if (!consumerChannel) {
    throw new Error("RabbitMQ consumer is not connected");
  }
  return consumerChannel;
}
