import assert from "node:assert/strict";
import test from "node:test";

process.env.DB_URL ??= "postgresql://test:test@localhost:5432/test";
const { addCountsToRollups } =
  await import("../../dist/worker/rollup-buffer.js");

test("groups rollups by UTC minute, service, and level", () => {
  const rollups = new Map();
  addCountsToRollups(rollups, [
    log("2026-08-22T12:34:01.123Z", "api", "info"),
    log("2026-08-22T14:34:59.999+02:00", "api", "info"),
    log("2026-08-22T12:34:30.000Z", "api", "error"),
    log("2026-08-22T12:34:45.000Z", "worker", "info"),
  ]);

  assert.deepEqual(
    [...rollups.values()].map((rollup) => ({
      bucketStart: rollup.bucketStart.toISOString(),
      service: rollup.service,
      level: rollup.level,
      count: rollup.count,
    })),
    [
      {
        bucketStart: "2026-08-22T12:34:00.000Z",
        service: "api",
        level: "info",
        count: 2,
      },
      {
        bucketStart: "2026-08-22T12:34:00.000Z",
        service: "api",
        level: "error",
        count: 1,
      },
      {
        bucketStart: "2026-08-22T12:34:00.000Z",
        service: "worker",
        level: "info",
        count: 1,
      },
    ],
  );
});

function log(timestamp, service, level) {
  return { timestamp, service, level, message: "test" };
}
