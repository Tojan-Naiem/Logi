import test, { before } from "node:test";
import assert from "node:assert/strict";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:8080";
const PERSISTENCE_TIMEOUT_MS = 15_000;
const STARTUP_TIMEOUT_MS = 30_000;
const REQUEST_TIMEOUT_MS = 5_000;

before(async () => {
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BASE_URL}/health`);
      if (response.ok) return;
    } catch {
      // The API may still be starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  assert.fail(`API at ${BASE_URL} did not become healthy`);
});

async function createLogs(logs) {
  const { response, body } = await requestJson("/logs", {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({ logs }),
  });

  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.accepted, logs.length);
  assert.deepEqual(body.rejected, []);
}

async function requestJson(path, options) {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const body = await response.json();
  return { response, body };
}

async function getLogs(params = "") {
  const { response, body } = await requestJson(`/logs${params}`);

  assert.equal(response.status, 200, JSON.stringify(body));
  return body;
}

function validLog(overrides = {}) {
  return {
    timestamp: new Date(Date.now() - 60_000).toISOString(),
    level: "info",
    service: `contract-test-${crypto.randomUUID()}`,
    message: "contract test message",
    attributes: { region: "eu-west", cached: false, attempts: 1 },
    ...overrides,
  };
}

function testQuery(service, timestamp, additionalParams = "") {
  const since = new Date(timestamp.getTime() - 5 * 60_000).toISOString();
  const until = new Date(timestamp.getTime() + 60_000).toISOString();

  return (
    `?service=${encodeURIComponent(service)}` +
    `&since=${encodeURIComponent(since)}` +
    `&until=${encodeURIComponent(until)}` +
    additionalParams
  );
}

async function waitForLogs(service, timestamp, testId, expectedCount) {
  const deadline = Date.now() + PERSISTENCE_TIMEOUT_MS;

  while (Date.now() < deadline) {
    try {
      const result = await getLogs(testQuery(service, timestamp, "&limit=100"));
      if (result.logs.length === expectedCount) return result.logs;
    } catch (error) {
      if (error?.name !== "TimeoutError") throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  assert.fail(
    `Timed out waiting for ${expectedCount} persisted logs for test ${testId}`,
  );
}

test("partially accepts a batch and reports rejected item indexes", async () => {
  const acceptedLog = validLog();
  const { response, body } = await requestJson("/logs", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      logs: [acceptedLog, { ...acceptedLog, level: "fatal" }],
    }),
  });

  assert.equal(response.status, 200);
  assert.equal(body.accepted, 1);
  assert.deepEqual(body.rejected, [
    { index: 1, reason: "level must be one of: debug, info, warn, error" },
  ]);
});

test("rejects a batch when every log is invalid", async () => {
  const log = validLog();
  const { response, body } = await requestJson("/logs", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      logs: [
        { ...log, timestamp: "not-a-timestamp" },
        { ...log, message: "" },
      ],
    }),
  });

  assert.equal(response.status, 400);
  assert.equal(body.accepted, 0);
  assert.deepEqual(
    body.rejected.map(({ index }) => index),
    [0, 1],
  );
});

test("rejects malformed JSON and invalid top-level request structures", async () => {
  const malformedResponse = await fetch(`${BASE_URL}/logs`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: '{"logs":[',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  assert.equal(malformedResponse.status, 400);
  assert.deepEqual(await malformedResponse.json(), {
    error: "Malformed JSON body",
  });

  for (const invalidBody of [{ log: validLog() }, { logs: "invalid" }, []]) {
    const { response, body } = await requestJson("/logs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(invalidBody),
    });
    assert.equal(response.status, 400);
    assert.deepEqual(body, { error: "Invalid request structure" });
  }
});

test("rejects future timestamps and nested attributes", async () => {
  const log = validLog();
  const { response, body } = await requestJson("/logs", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      logs: [
        {
          ...log,
          timestamp: new Date(Date.now() + 6 * 60_000).toISOString(),
        },
        { ...log, attributes: { request: { id: "nested" } } },
      ],
    }),
  });

  assert.equal(response.status, 400);
  assert.equal(body.accepted, 0);
  assert.match(body.rejected[0].reason, /five minutes in the future/);
  assert.match(body.rejected[1].reason, /strings, numbers, or booleans/);
});

test("combines service, level, time, message, and attribute filters", async () => {
  const testId = crypto.randomUUID();
  const service = `filters-test-${testId}`;
  const timestamp = new Date(Date.now() - 60_000);
  await createLogs([
    validLog({
      timestamp: timestamp.toISOString(),
      service,
      level: "error",
      message: `payment failed ${testId}`,
      attributes: { testId, region: "eu-west" },
    }),
    validLog({
      timestamp: timestamp.toISOString(),
      service,
      level: "info",
      message: `payment accepted ${testId}`,
      attributes: { testId, region: "eu-west" },
    }),
  ]);
  await waitForLogs(service, timestamp, testId, 2);

  const result = await getLogs(
    testQuery(
      service,
      timestamp,
      `&level=error&q=${encodeURIComponent("payment failed")}` +
        `&attr.testId=${encodeURIComponent(testId)}` +
        "&attr.region=eu-west&limit=10",
    ),
  );

  assert.equal(result.logs.length, 1);
  assert.equal(result.logs[0].level, "error");
  assert.equal(result.logs[0].attributes.testId, testId);
});

test("rejects invalid limits, timestamps, ranges, and cursors", async () => {
  const invalidQueries = [
    "?limit=0",
    "?limit=1001",
    "?limit=many",
    "?since=invalid",
    "?since=2026-01-02T00%3A00%3A00Z&until=2026-01-01T00%3A00%3A00Z",
    "?cursor=not-a-cursor",
  ];

  for (const query of invalidQueries) {
    const { response, body } = await requestJson(`/logs${query}`);
    assert.equal(response.status, 400, query);
    assert.equal(typeof body.error, "string", query);
  }
});

test("returns an empty result for filters that match no logs", async () => {
  const result = await getLogs(
    testQuery(`missing-${crypto.randomUUID()}`, new Date(Date.now() - 60_000)),
  );
  assert.deepEqual(result, { logs: [], next_cursor: null });
});

test("cursor pagination returns all logs exactly once in deterministic order", async () => {
  const testId = crypto.randomUUID();
  const service = `cursor-test-${testId}`;
  const firstTimestamp = new Date(Date.now() - 60_000);
  const timestamps = [
    firstTimestamp,
    firstTimestamp,
    firstTimestamp,
    new Date(firstTimestamp.getTime() - 60_000),
    new Date(firstTimestamp.getTime() - 120_000),
  ];
  const logs = timestamps.map((timestamp, index) => ({
    timestamp: timestamp.toISOString(),
    level: "info",
    service,
    message: `${testId}-${index + 1}`,
    attributes: { testId },
  }));

  await createLogs(logs);
  await waitForLogs(service, firstTimestamp, testId, logs.length);

  const firstPage = await getLogs(
    testQuery(service, firstTimestamp, "&limit=2"),
  );
  assert.equal(firstPage.logs.length, 2);
  assert.ok(firstPage.next_cursor);

  const secondPage = await getLogs(
    testQuery(
      service,
      firstTimestamp,
      `&limit=2&cursor=${encodeURIComponent(firstPage.next_cursor)}`,
    ),
  );
  assert.equal(secondPage.logs.length, 2);
  assert.ok(secondPage.next_cursor);

  const thirdPage = await getLogs(
    testQuery(
      service,
      firstTimestamp,
      `&limit=2&cursor=${encodeURIComponent(secondPage.next_cursor)}`,
    ),
  );
  assert.equal(thirdPage.logs.length, 1);
  assert.equal(thirdPage.next_cursor, null);

  const allLogs = [...firstPage.logs, ...secondPage.logs, ...thirdPage.logs];

  assert.equal(allLogs.length, logs.length);
  assert.equal(new Set(allLogs.map((log) => log.id)).size, logs.length);
  assert.deepEqual(
    new Set(allLogs.map((log) => log.message)),
    new Set(logs.map((log) => log.message)),
  );

  for (let index = 1; index < allLogs.length; index += 1) {
    const previous = allLogs[index - 1];
    const current = allLogs[index];
    const previousTimestamp = new Date(previous.timestamp).getTime();
    const currentTimestamp = new Date(current.timestamp).getTime();

    assert.ok(previousTimestamp >= currentTimestamp);
    if (previousTimestamp === currentTimestamp) {
      assert.ok(previous.id > current.id, "Equal timestamps must sort by id");
    }
  }
});

test("returns logs with identical timestamps in deterministic order", async () => {
  const testId = crypto.randomUUID();
  const service = `ordering-test-${testId}`;
  const testTimestamp = new Date(Date.now() - 60_000);
  const timestamp = testTimestamp.toISOString();
  const logs = [1, 2, 3].map((number) => ({
    timestamp,
    level: "info",
    service,
    message: `${testId}-${number}`,
    attributes: { testId },
  }));

  await createLogs(logs);
  await waitForLogs(service, testTimestamp, testId, logs.length);

  const query = testQuery(service, testTimestamp, "&limit=10");
  const firstRequest = await getLogs(query);
  const secondRequest = await getLogs(query);
  const firstOrder = firstRequest.logs.map((log) => log.id);
  const secondOrder = secondRequest.logs.map((log) => log.id);

  assert.equal(firstOrder.length, logs.length);
  assert.deepEqual(firstOrder, secondOrder);
  assert.deepEqual(
    firstOrder,
    [...firstOrder].sort((a, b) => b - a),
  );
});

test("aggregates logs with grouping and returns null without grouping", async () => {
  const testId = crypto.randomUUID();
  const service = `aggregation-test-${testId}`;
  const timestamp = new Date(Date.now() - 60_000);
  const logs = ["error", "error", "info"].map((level, index) =>
    validLog({
      timestamp: timestamp.toISOString(),
      service,
      level,
      message: `aggregation ${testId} ${index}`,
      attributes: { testId },
    }),
  );

  await createLogs(logs);
  await waitForLogs(service, timestamp, testId, logs.length);

  const commonQuery = testQuery(
    service,
    timestamp,
    `&bucket=1m&attr.testId=${encodeURIComponent(testId)}`,
  ).slice(1);
  const grouped = await requestJson(
    `/logs/aggregate?${commonQuery}&group_by=level`,
  );
  assert.equal(grouped.response.status, 200, JSON.stringify(grouped.body));
  assert.deepEqual(
    Object.fromEntries(
      grouped.body.buckets.map((bucket) => [bucket.group, bucket.count]),
    ),
    { error: 2, info: 1 },
  );

  const ungrouped = await requestJson(`/logs/aggregate?${commonQuery}`);
  assert.equal(ungrouped.response.status, 200, JSON.stringify(ungrouped.body));
  assert.equal(ungrouped.body.buckets.length, 1);
  assert.equal(ungrouped.body.buckets[0].group, null);
  assert.equal(ungrouped.body.buckets[0].count, logs.length);
});
