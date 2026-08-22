import type { InsertLogType } from "../../types.js";

const BINARY_COPY_HEADER = Buffer.from([
  0x50, 0x47, 0x43, 0x4f, 0x50, 0x59, 0x0a, 0xff, 0x0d, 0x0a, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
]);
const BINARY_COPY_TRAILER = Buffer.from([0xff, 0xff]);
const POSTGRES_EPOCH_MS = Date.UTC(2000, 0, 1);
const COLUMN_COUNT = 5;
const ROWS_PER_CHUNK = 1_000;

export function* toBinaryCopyChunks(logs: InsertLogType[]): Generator<Buffer> {
  yield BINARY_COPY_HEADER;

  for (let start = 0; start < logs.length; start += ROWS_PER_CHUNK) {
    yield encodeChunk(
      logs,
      start,
      Math.min(start + ROWS_PER_CHUNK, logs.length),
    );
  }

  yield BINARY_COPY_TRAILER;
}

function encodeChunk(logs: InsertLogType[], start: number, end: number) {
  const rowCount = end - start;
  const timestamps = new BigInt64Array(rowCount);
  const levelLengths = new Uint32Array(rowCount);
  const serviceLengths = new Uint32Array(rowCount);
  const messageLengths = new Uint32Array(rowCount);
  const attributeLengths = new Int32Array(rowCount);
  const attributeJson = new Array<string | undefined>(rowCount);
  attributeLengths.fill(-1);

  let chunkSize = 0;
  for (let index = 0; index < rowCount; index += 1) {
    const log = logs[start + index];
    timestamps[index] =
      BigInt(Date.parse(log.timestamp) - POSTGRES_EPOCH_MS) * 1_000n;
    levelLengths[index] = Buffer.byteLength(log.level);
    serviceLengths[index] = Buffer.byteLength(log.service);
    messageLengths[index] = Buffer.byteLength(log.message);

    let attributesSize = 0;
    if (log.attributes !== undefined) {
      const json = JSON.stringify(log.attributes);
      attributeJson[index] = json;
      attributeLengths[index] = Buffer.byteLength(json) + 1;
      attributesSize = attributeLengths[index];
    }

    chunkSize +=
      2 +
      5 * 4 +
      8 +
      levelLengths[index] +
      serviceLengths[index] +
      messageLengths[index] +
      attributesSize;
  }

  const chunk = Buffer.allocUnsafe(chunkSize);
  let offset = 0;

  for (let index = 0; index < rowCount; index += 1) {
    const log = logs[start + index];
    chunk.writeInt16BE(COLUMN_COUNT, offset);
    offset += 2;

    chunk.writeInt32BE(8, offset);
    chunk.writeBigInt64BE(timestamps[index], offset + 4);
    offset += 12;

    offset = writeText(chunk, offset, log.level, levelLengths[index]);
    offset = writeText(chunk, offset, log.service, serviceLengths[index]);
    offset = writeText(chunk, offset, log.message, messageLengths[index]);

    const attributesLength = attributeLengths[index];
    chunk.writeInt32BE(attributesLength, offset);
    offset += 4;
    if (attributesLength !== -1) {
      chunk[offset] = 1;
      offset += 1;
      offset += chunk.write(attributeJson[index]!, offset, "utf8");
    }
  }

  return chunk;
}

function writeText(
  target: Buffer,
  offset: number,
  value: string,
  byteLength: number,
) {
  target.writeInt32BE(byteLength, offset);
  return offset + 4 + target.write(value, offset + 4, byteLength, "utf8");
}
