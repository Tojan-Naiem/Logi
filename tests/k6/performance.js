import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Gauge } from "k6/metrics";

const BASE_URL = __ENV.BASE_URL || "http://localhost:8080";

// ------------------------------------------------------------
// Test configuration
// ------------------------------------------------------------

const AGG_VUS = 1;
const acceptedLogs = new Counter("accepted_logs");
const consistencyPassed = new Counter("consistency_passed");
const drainPassed = new Counter("drain_passed");
const drainVisibleLogs = new Gauge("drain_visible_logs");
const CONSISTENCY_CHECKS = 4;
const CONSISTENCY_LOGS_PER_CHECK = 10;
const CONSISTENCY_TIMEOUT_SECONDS = 20;
const CONSISTENCY_RUN_ID = Date.now();
const RUN_ID = __ENV.RUN_ID || "local-performance";
const LOAD_SERVICE = `k6-load-${RUN_ID}`;
const LOAD_STARTED_AT = new Date(Date.now() - 60_000).toISOString();
const DRAIN_TIMEOUT_SECONDS = Number(__ENV.DRAIN_TIMEOUT_SECONDS || 30);

// Batch size.
// 100 logs/request × 150 requests/s = 15,000 logs/s.
const BATCH_SIZE = Number(__ENV.BATCH_SIZE || 100);

// Target ingestion rate.
const TARGET_LOGS_PER_SECOND = Number(__ENV.TARGET_LOGS_PER_SECOND || 15_000);

// Each VU can generate multiple requests.
// This is intentionally configured as a rate test rather than
// relying on constant-VUs alone.
const INGEST_REQUEST_RATE = TARGET_LOGS_PER_SECOND / BATCH_SIZE;

// Keep enough VUs available for requests waiting on durable RabbitMQ confirms.
// Both values remain overridable for experiments on slower machines.
const INGEST_VUS = Number(
  __ENV.INGEST_VUS || Math.max(300, Math.ceil(INGEST_REQUEST_RATE * 2)),
);
const MAX_INGEST_VUS = Number(
  __ENV.MAX_INGEST_VUS || Math.max(500, Math.ceil(INGEST_REQUEST_RATE * 3.5)),
);

// Test duration.
const INGEST_DURATION_SECONDS = Number(__ENV.INGEST_DURATION_SECONDS || 60);
const INGEST_DURATION = `${INGEST_DURATION_SECONDS}s`;
const EXPECTED_LOGS = TARGET_LOGS_PER_SECOND * INGEST_DURATION_SECONDS;

// ------------------------------------------------------------
// Test scenarios
// ------------------------------------------------------------

export const options = {
  scenarios: {
    ingestion: {
      executor: "constant-arrival-rate",

      // 150 requests/sec × 100 logs = 15,000 logs/sec.
      rate: INGEST_REQUEST_RATE,
      timeUnit: "1s",

      duration: INGEST_DURATION,

      preAllocatedVUs: INGEST_VUS,
      maxVUs: MAX_INGEST_VUS,

      exec: "ingestion",
    },

    aggregation: {
      executor: "constant-arrival-rate",
      rate: 1,
      timeUnit: "1s",
      duration: INGEST_DURATION,
      preAllocatedVUs: AGG_VUS,
      maxVUs: 10,

      exec: "primaryAggregation",

      startTime: "5s",
    },

    consistency: {
      executor: "per-vu-iterations",
      vus: CONSISTENCY_CHECKS,
      iterations: 1,
      maxDuration: "30s",
      exec: "consistencyProbe",
      startTime: "10s",
    },

    post_load_drain: {
      executor: "per-vu-iterations",
      vus: 1,
      iterations: 1,
      maxDuration: `${DRAIN_TIMEOUT_SECONDS + 5}s`,
      exec: "postLoadDrain",
      startTime: `${INGEST_DURATION_SECONDS + 5}s`,
    },
  },

  thresholds: {
    // ----------------------------------------------------------
    // Ingestion
    // ----------------------------------------------------------

    "http_req_failed{type:ingest}": ["rate==0"],

    // Materialize the tagged duration submetric for handleSummary.
    // This observational threshold always passes.
    "http_req_duration{type:ingest}": ["p(95)>=0"],

    accepted_logs: [`count>=${EXPECTED_LOGS}`],

    dropped_iterations: ["count==0"],

    consistency_passed: [`count==${CONSISTENCY_CHECKS}`],

    drain_passed: ["count==1"],

    // ----------------------------------------------------------
    // Primary aggregation
    // ----------------------------------------------------------

    "http_req_failed{type:aggregate}": ["rate==0"],

    "http_req_duration{type:aggregate}": ["p(95)<1000"],
  },
};

// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------

function makeLog(index) {
  return {
    timestamp: new Date().toISOString(),

    level: index % 10 === 0 ? "error" : "info",

    service: LOAD_SERVICE,

    message: `load test log ${index}`,

    attributes: {
      user_id: String(index % 10000),
      region: index % 3 === 0 ? "us-east" : "eu-west",
      request_id: `load-test-${index}`,
    },
  };
}

function createBatch() {
  const logs = [];

  for (let i = 0; i < BATCH_SIZE; i++) {
    logs.push(makeLog(i));
  }

  return JSON.stringify({ logs });
}

// Reuse the same payload to reduce k6-side CPU overhead.
const INGEST_PAYLOAD = createBatch();

const INGEST_PARAMS = {
  headers: {
    "Content-Type": "application/json",
  },

  tags: {
    type: "ingest",
  },
};

// ------------------------------------------------------------
// 1. INGESTION
// ------------------------------------------------------------

export function ingestion() {
  const res = http.post(`${BASE_URL}/logs`, INGEST_PAYLOAD, INGEST_PARAMS);

  check(
    res,
    {
      "ingestion status is 200": (r) => r.status === 200,

      "ingestion accepted logs": (r) => {
        try {
          const body = r.json();

          return typeof body.accepted === "number" && body.accepted > 0;
        } catch (e) {
          return false;
        }
      },
    },
    {
      type: "ingest",
    },
  );

  if (res.status === 200) {
    try {
      acceptedLogs.add(Number(res.json().accepted) || 0);
    } catch {
      // The response check records malformed success responses.
    }
  }
}

// ------------------------------------------------------------
// 2. PRIMARY AGGREGATION
// ------------------------------------------------------------

export function primaryAggregation() {
  const until = new Date(Date.now() + 60_000).toISOString();

  const url =
    `${BASE_URL}/logs/aggregate` +
    `?service=${encodeURIComponent(LOAD_SERVICE)}` +
    `&since=${encodeURIComponent(LOAD_STARTED_AT)}` +
    `&until=${encodeURIComponent(until)}` +
    `&bucket=1m`;

  const res = http.get(url, {
    tags: {
      type: "aggregate",
    },
  });

  check(
    res,
    {
      "aggregation status is 200": (r) => r.status === 200,

      "aggregation returns buckets": (r) => {
        try {
          return Array.isArray(r.json().buckets);
        } catch (e) {
          return false;
        }
      },
    },
    {
      type: "aggregate",
    },
  );
}

// ------------------------------------------------------------
// 4. COMPLETE POST-LOAD DRAIN
// ------------------------------------------------------------

export function postLoadDrain() {
  const deadline = Date.now() + DRAIN_TIMEOUT_SECONDS * 1_000;
  let visibleLogs = 0;

  while (Date.now() < deadline) {
    const until = new Date(Date.now() + 60_000).toISOString();
    const url =
      `${BASE_URL}/logs/aggregate` +
      `?service=${encodeURIComponent(LOAD_SERVICE)}` +
      `&since=${encodeURIComponent(LOAD_STARTED_AT)}` +
      `&until=${encodeURIComponent(until)}` +
      `&bucket=1d`;
    const response = http.get(url, { tags: { type: "drain" } });

    if (response.status === 200) {
      try {
        const buckets = response.json().buckets;
        visibleLogs = Array.isArray(buckets)
          ? buckets.reduce(
              (total, bucket) => total + Number(bucket.count || 0),
              0,
            )
          : 0;
        drainVisibleLogs.add(visibleLogs);
        if (visibleLogs >= EXPECTED_LOGS) {
          drainPassed.add(1);
          break;
        }
      } catch {
        // Keep polling until the drain deadline.
      }
    }

    sleep(0.25);
  }

  check(null, {
    "all accepted load logs became queryable within drain window": () =>
      visibleLogs >= EXPECTED_LOGS,
  });
}

// ------------------------------------------------------------
// 3. CONSISTENCY / FRESHNESS
// ------------------------------------------------------------

export function consistencyProbe() {
  const probeId = `${CONSISTENCY_RUN_ID}-${__VU}`;
  const service = `k6-consistency-${probeId}`;
  const timestamp = new Date();
  const logs = Array.from(
    { length: CONSISTENCY_LOGS_PER_CHECK },
    (_, index) => ({
      timestamp: timestamp.toISOString(),
      level: "info",
      service,
      message: `consistency probe ${probeId}-${index}`,
      attributes: { consistency_probe: probeId },
    }),
  );

  const ingestResponse = http.post(
    `${BASE_URL}/logs`,
    JSON.stringify({ logs }),
    {
      headers: { "Content-Type": "application/json" },
      tags: { type: "consistency_ingest" },
    },
  );

  if (ingestResponse.status !== 200) {
    check(ingestResponse, {
      "consistency probe was durably accepted": () => false,
    });
    return;
  }

  const since = new Date(timestamp.getTime() - 60_000).toISOString();
  const deadline = Date.now() + CONSISTENCY_TIMEOUT_SECONDS * 1_000;
  let visible = false;

  while (Date.now() < deadline) {
    const until = new Date(Date.now() + 1_000).toISOString();
    const url =
      `${BASE_URL}/logs/aggregate` +
      `?since=${encodeURIComponent(since)}` +
      `&until=${encodeURIComponent(until)}` +
      `&bucket=1m` +
      `&group_by=service` +
      `&service=${encodeURIComponent(service)}`;

    const response = http.get(url, {
      tags: { type: "consistency_query" },
    });

    if (response.status === 200) {
      try {
        const buckets = response.json().buckets;
        const count = Array.isArray(buckets)
          ? buckets.reduce(
              (total, bucket) => total + Number(bucket.count || 0),
              0,
            )
          : 0;

        if (count >= CONSISTENCY_LOGS_PER_CHECK) {
          visible = true;
          consistencyPassed.add(1);
          break;
        }
      } catch {
        // Keep polling until the freshness deadline.
      }
    }

    sleep(1);
  }

  check(null, {
    "accepted logs became queryable within 20 seconds": () => visible,
  });
}

// ------------------------------------------------------------
// Summary
// ------------------------------------------------------------

export function handleSummary(data) {
  const metrics = data.metrics;

  const acceptedCount = metrics.accepted_logs?.values?.count || 0;
  const consistencyCount = metrics.consistency_passed?.values?.count || 0;
  const drainCount = metrics.drain_passed?.values?.count || 0;
  const visibleCount = metrics.drain_visible_logs?.values?.value || 0;

  const aggregateP95 =
    metrics["http_req_duration{type:aggregate}"] &&
    metrics["http_req_duration{type:aggregate}"].values
      ? metrics["http_req_duration{type:aggregate}"].values["p(95)"]
      : null;

  const ingestDuration = metrics["http_req_duration{type:ingest}"]?.values;
  const ingestP95 = ingestDuration?.["p(95)"] ?? null;
  const ingestMax = ingestDuration?.max ?? null;

  const ingestFailed =
    metrics["http_req_failed{type:ingest}"] &&
    metrics["http_req_failed{type:ingest}"].values
      ? metrics["http_req_failed{type:ingest}"].values.rate
      : null;

  const aggregateFailed =
    metrics["http_req_failed{type:aggregate}"] &&
    metrics["http_req_failed{type:aggregate}"].values
      ? metrics["http_req_failed{type:aggregate}"].values.rate
      : null;

  const actualLogsPerSecond = acceptedCount / INGEST_DURATION_SECONDS;
  const ingestRate = actualLogsPerSecond / BATCH_SIZE;

  const output = `
============================================================
LOGI PERFORMANCE TEST
============================================================

INGESTION
------------------------------------------------------------
Target logs/sec:          ${TARGET_LOGS_PER_SECOND}
Batch size:               ${BATCH_SIZE}
Target requests/sec:      ${INGEST_REQUEST_RATE}

Actual requests/sec:      ${ingestRate.toFixed(2)}
Actual logs/sec:          ${actualLogsPerSecond.toFixed(2)}

Ingestion failed rate:    ${
    ingestFailed !== null ? (ingestFailed * 100).toFixed(4) + "%" : "N/A"
  }

HTTP p95 latency:         ${
    ingestP95 !== null ? ingestP95.toFixed(2) + " ms" : "N/A"
  }
HTTP max latency:         ${
    ingestMax !== null ? ingestMax.toFixed(2) + " ms" : "N/A"
  }

Target logs/sec reached:  ${
    actualLogsPerSecond >= TARGET_LOGS_PER_SECOND ? "PASS" : "FAIL"
  }

No failed ingestion:      ${ingestFailed === 0 ? "PASS" : "FAIL"}


PRIMARY AGGREGATION
------------------------------------------------------------
Query:
  /logs/aggregate
  service=${LOAD_SERVICE}
  bucket=1m

p95:                      ${
    aggregateP95 !== null ? aggregateP95.toFixed(2) + " ms" : "N/A"
  }

Aggregation failed rate:  ${
    aggregateFailed !== null ? (aggregateFailed * 100).toFixed(4) + "%" : "N/A"
  }

p95 < 1 second:           ${
    aggregateP95 !== null && aggregateP95 < 1000 ? "PASS" : "FAIL"
  }

No failed aggregation:   ${aggregateFailed === 0 ? "PASS" : "FAIL"}


CONSISTENCY
------------------------------------------------------------
Queryable within 20s:    ${consistencyCount}/${CONSISTENCY_CHECKS}
Freshness requirement:   ${
    consistencyCount === CONSISTENCY_CHECKS ? "PASS" : "FAIL"
  }

Complete load visible:   ${visibleCount}/${acceptedCount}
Drain window:            ${DRAIN_TIMEOUT_SECONDS}s
Complete drain:          ${
    drainCount === 1 && visibleCount >= acceptedCount ? "PASS" : "FAIL"
  }


============================================================
`;

  return {
    stdout: output,
    "tests/results/performance-summary.json": JSON.stringify(data, null, 2),
  };
}
