import assert from "node:assert/strict";
import test from "node:test";

process.env.DB_URL ??= "postgresql://test:test@localhost:5432/test";
const { LogBuffer } = await import("../../dist/services/log-buffer.js");

function logs(count, service = "test") {
  return Array.from({ length: count }, (_, index) => ({
    timestamp: "2026-01-01T00:00:00.000Z",
    level: "info",
    service,
    message: `log-${index}`,
  }));
}

test("commits queued requests in bounded batches without splitting requests", async () => {
  const batches = [];
  const buffer = new LogBuffer({
    maxBatchSize: 3,
    flushIntervalMs: 60_000,
    persist: async (batch) => batches.push(batch),
    afterPersist: () => {},
  });

  const writes = [buffer.add(logs(2, "one")), buffer.add(logs(2, "two"))];
  await buffer.flush();
  await Promise.all(writes);

  assert.deepEqual(
    batches.map((batch) => batch.map((log) => log.service)),
    [
      ["one", "one"],
      ["two", "two"],
    ],
  );
});

test("keeps a request larger than the batch limit atomic", async () => {
  const batchSizes = [];
  const buffer = new LogBuffer({
    maxBatchSize: 3,
    flushIntervalMs: 60_000,
    persist: async (batch) => batchSizes.push(batch.length),
    afterPersist: () => {},
  });

  const write = buffer.add(logs(5));
  await buffer.flush();
  await write;

  assert.deepEqual(batchSizes, [5]);
});

test("settles only requests included in each persisted batch", async () => {
  const completed = [];
  let releaseFirst;
  const firstPersisted = new Promise((resolve) => {
    releaseFirst = resolve;
  });
  let releaseSecond;
  const secondPersisted = new Promise((resolve) => {
    releaseSecond = resolve;
  });
  let persistCount = 0;
  const buffer = new LogBuffer({
    maxBatchSize: 2,
    flushIntervalMs: 60_000,
    persist: async () => {
      persistCount += 1;
      if (persistCount === 1) await firstPersisted;
      if (persistCount === 2) await secondPersisted;
    },
    afterPersist: () => {},
  });

  const first = buffer
    .add(logs(2, "first"))
    .then(() => completed.push("first"));
  const second = buffer
    .add(logs(2, "second"))
    .then(() => completed.push("second"));

  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(completed, []);
  releaseFirst();
  await first;
  assert.deepEqual(completed, ["first"]);
  releaseSecond();
  await second;
  assert.deepEqual(completed, ["first", "second"]);
});
