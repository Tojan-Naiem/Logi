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

  let rows: Buffer[] = [];
  for (const log of logs) {
    rows.push(encodeRow(log));
    if (rows.length === ROWS_PER_CHUNK) {
      yield Buffer.concat(rows);
      rows = [];
    }
  }

  if (rows.length > 0) yield Buffer.concat(rows);
  yield BINARY_COPY_TRAILER;
}

function encodeRow(log: InsertLogType): Buffer {
  const timestamp = encodeTimestamp(log.timestamp);
  const level = Buffer.from(log.level);
  const service = Buffer.from(log.service);
  const message = Buffer.from(log.message);
  const attributes =
    log.attributes === undefined
      ? undefined
      : Buffer.concat([
          Buffer.from([1]),
          Buffer.from(JSON.stringify(log.attributes)),
        ]);
  const fields = [timestamp, level, service, message, attributes];
  const size =
    2 +
    fields.reduce((total, field) => total + 4 + (field?.byteLength ?? 0), 0);
  const row = Buffer.allocUnsafe(size);
  let offset = 0;

  row.writeInt16BE(COLUMN_COUNT, offset);
  offset += 2;

  for (const field of fields) {
    if (field === undefined) {
      row.writeInt32BE(-1, offset);
      offset += 4;
      continue;
    }

    row.writeInt32BE(field.byteLength, offset);
    offset += 4;
    field.copy(row, offset);
    offset += field.byteLength;
  }

  return row;
}

function encodeTimestamp(value: string): Buffer {
  const timestamp = Buffer.allocUnsafe(8);
  const milliseconds = Date.parse(value) - POSTGRES_EPOCH_MS;
  timestamp.writeBigInt64BE(BigInt(milliseconds) * 1_000n);
  return timestamp;
}
