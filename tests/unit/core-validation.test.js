import assert from "node:assert/strict";
import test from "node:test";

import {
  getLogBatch,
  validateAggregateQuery,
  validateLog,
  validateLogsQuery,
} from "../../dist/validation/log.validation.js";
import { decodeCursor, encodeCursor } from "../../dist/utils/cursor.js";
import { parseAttributes } from "../../dist/utils/log-query.js";

const validLog = {
  timestamp: "2026-01-01T12:00:00.000Z",
  level: "info",
  service: "checkout",
  message: "payment accepted",
  attributes: {
    user_id: "42",
    retries: 1,
    cached: false,
  },
};

test("extracts only a valid top-level log batch", () => {
  assert.deepEqual(getLogBatch({ logs: [validLog] }), [validLog]);
  assert.equal(getLogBatch({ log: validLog }), null);
  assert.equal(getLogBatch({ logs: "invalid" }), null);
  assert.equal(getLogBatch(null), null);
});

test("accepts a valid structured log", () => {
  const result = validateLog(validLog);

  assert.equal(result.success, true);
  if (result.success) assert.deepEqual(result.data, validLog);
});

test("rejects future timestamps and nested attributes", () => {
  const futureTimestamp = new Date(Date.now() + 6 * 60_000).toISOString();
  const futureResult = validateLog({
    ...validLog,
    timestamp: futureTimestamp,
  });
  const nestedResult = validateLog({
    ...validLog,
    attributes: { request: { id: "abc" } },
  });

  assert.deepEqual(futureResult, {
    success: false,
    error: "timestamp must not be more than five minutes in the future",
  });
  assert.deepEqual(nestedResult, {
    success: false,
    error: "attribute values must be strings, numbers, or booleans",
  });
});

test("applies query defaults and validates ranges and limits", () => {
  const validResult = validateLogsQuery({
    service: "checkout",
    level: "error",
    limit: "500",
  });

  assert.equal(validResult.success, true);
  if (validResult.success) {
    assert.equal(validResult.data.service, "checkout");
    assert.equal(validResult.data.level, "error");
    assert.equal(validResult.data.limit, 500);
  }

  assert.equal(validateLogsQuery({ limit: "0" }).success, false);
  assert.equal(validateLogsQuery({ limit: "many" }).success, false);
  assert.equal(
    validateLogsQuery({
      since: "2026-01-02T00:00:00Z",
      until: "2026-01-01T00:00:00Z",
    }).success,
    false,
  );
});

test("validates required aggregation parameters", () => {
  const validResult = validateAggregateQuery({
    since: "2026-01-01T00:00:00Z",
    until: "2026-01-02T00:00:00Z",
    bucket: "1h",
    group_by: "service",
  });

  assert.equal(validResult.success, true);
  assert.equal(validateAggregateQuery({ bucket: "1h" }).success, false);
  assert.equal(
    validateAggregateQuery({
      since: "2026-01-01T00:00:00Z",
      until: "2026-01-02T00:00:00Z",
      bucket: "2h",
    }).success,
    false,
  );
});

test("parses attribute filters and rejects invalid values", () => {
  assert.deepEqual(
    parseAttributes({
      service: "checkout",
      "attr.user_id": "42",
      "attr.region": "eu-west",
    }),
    { user_id: "42", region: "eu-west" },
  );

  assert.throws(
    () => parseAttributes({ "attr.user_id": ["42"] }),
    /Invalid attribute/,
  );
  assert.throws(() => parseAttributes({ "attr.": "42" }), /cannot be empty/);
});

test("round-trips valid cursors and rejects malformed cursors", () => {
  const cursorData = {
    timestamp: "2026-01-01T12:00:00.000Z",
    id: 123,
  };

  assert.deepEqual(decodeCursor(encodeCursor(cursorData)), cursorData);
  assert.throws(() => decodeCursor("not-a-cursor"), /invalid or malformed cursor/);
  assert.throws(
    () => decodeCursor(encodeCursor({ timestamp: cursorData.timestamp })),
    /invalid or malformed cursor/,
  );
});
