import assert from "node:assert/strict";
import test from "node:test";

import { toBinaryCopyChunks } from "../../dist/db/queries/binaryCopy.js";

test("encodes logs using PostgreSQL binary COPY framing", () => {
  const timestamp = "2026-01-01T12:00:00.000Z";
  const chunks = [
    ...toBinaryCopyChunks([
      {
        timestamp,
        level: "info",
        service: "api\tservice",
        message: "line one\nline two",
        attributes: { request_id: "abc", cached: false },
      },
    ]),
  ];

  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].subarray(0, 11).toString("latin1"), "PGCOPY\nÿ\r\n\0");
  assert.deepEqual(chunks[2], Buffer.from([0xff, 0xff]));

  const fields = decodeRow(chunks[1]);
  assert.equal(fields.length, 5);
  assert.equal(
    fields[0].readBigInt64BE(),
    BigInt(Date.parse(timestamp) - Date.UTC(2000, 0, 1)) * 1_000n,
  );
  assert.equal(fields[1].toString(), "info");
  assert.equal(fields[2].toString(), "api\tservice");
  assert.equal(fields[3].toString(), "line one\nline two");
  assert.equal(fields[4][0], 1);
  assert.deepEqual(JSON.parse(fields[4].subarray(1).toString()), {
    request_id: "abc",
    cached: false,
  });
});

test("encodes missing attributes as a null field", () => {
  const [, row] = [
    ...toBinaryCopyChunks([
      {
        timestamp: "2026-01-01T12:00:00.000Z",
        level: "warn",
        service: "worker",
        message: "retrying",
      },
    ]),
  ];

  assert.equal(decodeRow(row)[4], null);
});

test("encodes multibyte text using PostgreSQL byte lengths", () => {
  const [, row] = [
    ...toBinaryCopyChunks([
      {
        timestamp: "2026-01-01T12:00:00.000Z",
        level: "info",
        service: "خدمة",
        message: "ready 🚀",
        attributes: { region: "القدس" },
      },
    ]),
  ];

  const fields = decodeRow(row);
  assert.equal(fields[2].toString(), "خدمة");
  assert.equal(fields[3].toString(), "ready 🚀");
  assert.deepEqual(JSON.parse(fields[4].subarray(1).toString()), {
    region: "القدس",
  });
});

test("writes large batches as bounded COPY chunks", () => {
  const log = {
    timestamp: "2026-01-01T12:00:00.000Z",
    level: "info",
    service: "api",
    message: "ready",
  };
  const chunks = [
    ...toBinaryCopyChunks(Array.from({ length: 1001 }, () => log)),
  ];

  assert.equal(chunks.length, 4);
  assert.equal(countRows(chunks[1]), 1000);
  assert.equal(countRows(chunks[2]), 1);
});

function decodeRow(row) {
  const fieldCount = row.readInt16BE(0);
  const fields = [];
  let offset = 2;

  for (let index = 0; index < fieldCount; index += 1) {
    const length = row.readInt32BE(offset);
    offset += 4;

    if (length === -1) {
      fields.push(null);
      continue;
    }

    fields.push(row.subarray(offset, offset + length));
    offset += length;
  }

  assert.equal(offset, row.length);
  return fields;
}

function countRows(chunk) {
  let rows = 0;
  let offset = 0;

  while (offset < chunk.length) {
    const fieldCount = chunk.readInt16BE(offset);
    offset += 2;
    for (let index = 0; index < fieldCount; index += 1) {
      const length = chunk.readInt32BE(offset);
      offset += 4;
      if (length !== -1) offset += length;
    }
    rows += 1;
  }

  assert.equal(offset, chunk.length);
  return rows;
}
