import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { before } from "node:test";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:8080";
const REQUEST_TIMEOUT_MS = 5_000;
const STARTUP_TIMEOUT_MS = 30_000;
const PERSISTENCE_TIMEOUT_MS = 20_000;

const smokeId = randomUUID();
const service = `smoke-${smokeId}`;
const timestamp = new Date(Date.now() - 60_000);
const since = new Date(timestamp.getTime() - 60_000).toISOString();
const until = new Date(timestamp.getTime() + 60_000).toISOString();

async function request(path, options) {
  return fetch(`${BASE_URL}${path}`, {
    ...options,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

before(async () => {
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;

  while (Date.now() < deadline) {
    try {
      const response = await request("/health");
      if (response.status === 200) return;
    } catch {
      // The stack may still be starting.
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  assert.fail("API did not become healthy");
});

test("GET /health", async () => {
  const response = await request("/health");

  assert.equal(response.status, 200);
});

test("POST /logs", async () => {
  const response = await request("/logs", {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({
      logs: [
        {
          timestamp: timestamp.toISOString(),
          level: "info",
          service,
          message: "CI smoke test",
          attributes: {
            smoke_id: smokeId,
          },
        },
      ],
    }),
  });

  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.accepted, 1);
  assert.deepEqual(body.rejected, []);
});

test("GET /logs", async () => {
  const deadline = Date.now() + PERSISTENCE_TIMEOUT_MS;
  const query =
    `?service=${encodeURIComponent(service)}` +
    `&since=${encodeURIComponent(since)}` +
    `&until=${encodeURIComponent(until)}` +
    `&attr.smoke_id=${encodeURIComponent(smokeId)}`;

  while (Date.now() < deadline) {
    const response = await request(`/logs${query}`);
    const body = await response.json();

    assert.equal(response.status, 200);

    if (body.logs?.length === 1) {
      assert.equal(body.logs[0].service, service);
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  assert.fail("Accepted smoke-test log did not become queryable");
});

test("GET /logs/aggregate", async () => {
  const query =
    `?service=${encodeURIComponent(service)}` +
    `&since=${encodeURIComponent(since)}` +
    `&until=${encodeURIComponent(until)}` +
    `&bucket=1m` +
    `&attr.smoke_id=${encodeURIComponent(smokeId)}`;

  const response = await request(`/logs/aggregate${query}`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.ok(Array.isArray(body.buckets));
  assert.equal(
    body.buckets.reduce((total, bucket) => total + Number(bucket.count), 0),
    1,
  );
});
