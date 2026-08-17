import http from "k6/http";
import { check } from "k6";
import { Counter } from "k6/metrics";

const BASE_URL = "http://localhost:8080";

// ------------------------------------------------------------
// Test configuration
// ------------------------------------------------------------

const INGEST_VUS = 225;
const AGG_VUS = 1;
const MAX_INGEST_VUS = 300;
const acceptedLogs = new Counter("accepted_logs");

// Batch size.
// 100 logs/request × 150 requests/s = 15,000 logs/s.
const BATCH_SIZE = 100;

// Target ingestion rate.
const TARGET_LOGS_PER_SECOND = 15000;

// Each VU can generate multiple requests.
// This is intentionally configured as a rate test rather than
// relying on constant-VUs alone.
const INGEST_REQUEST_RATE = TARGET_LOGS_PER_SECOND / BATCH_SIZE;

// Test duration.
const INGEST_DURATION = "60s";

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
  },

  thresholds: {
    // ----------------------------------------------------------
    // Ingestion
    // ----------------------------------------------------------

    "http_req_failed{type:ingest}": [
      "rate==0",
    ],

    accepted_logs: ["count>=900000"],

    dropped_iterations: ["count==0"],

    // ----------------------------------------------------------
    // Primary aggregation
    // ----------------------------------------------------------

    "http_req_failed{type:aggregate}": [
      "rate==0",
    ],

    "http_req_duration{type:aggregate}": [
      "p(95)<1000",
    ],
  },
};

// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------

function makeLog(index) {
  return {
    timestamp: new Date().toISOString(),

    level: index % 10 === 0 ? "error" : "info",

    service: `service-${index % 10}`,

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
  const res = http.post(
    `${BASE_URL}/logs`,
    INGEST_PAYLOAD,
    INGEST_PARAMS
  );

  check(
    res,
    {
      "ingestion status is 200": (r) => r.status === 200,

      "ingestion accepted logs": (r) => {
        try {
          const body = r.json();

          return (
            typeof body.accepted === "number" &&
            body.accepted > 0
          );
        } catch (e) {
          return false;
        }
      },
    },
    {
      type: "ingest",
    }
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
  const now = new Date();

  // Look back far enough to include the existing dataset.
  const since = "2026-08-01T00:00:00.000Z";

  // Use current time as the upper bound so newly ingested
  // records become part of the query.
  const until = now.toISOString();

  const url =
    `${BASE_URL}/logs/aggregate` +
    `?since=${encodeURIComponent(since)}` +
    `&until=${encodeURIComponent(until)}` +
    `&bucket=1h` +
    `&group_by=service`;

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
    }
  );
}

// ------------------------------------------------------------
// Summary
// ------------------------------------------------------------

export function handleSummary(data) {
  const metrics = data.metrics;

  const acceptedCount = metrics.accepted_logs?.values?.count || 0;

  const aggregateP95 =
    metrics["http_req_duration{type:aggregate}"] &&
    metrics["http_req_duration{type:aggregate}"].values
      ? metrics["http_req_duration{type:aggregate}"].values["p(95)"]
      : null;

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

  const actualLogsPerSecond = acceptedCount / 60;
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
    ingestFailed !== null
      ? (ingestFailed * 100).toFixed(4) + "%"
      : "N/A"
  }

15k logs/sec target:      ${
    actualLogsPerSecond >= TARGET_LOGS_PER_SECOND
      ? "PASS"
      : "FAIL"
  }

No failed ingestion:      ${
    ingestFailed === 0
      ? "PASS"
      : "FAIL"
  }


PRIMARY AGGREGATION
------------------------------------------------------------
Query:
  /logs/aggregate
  bucket=1h
  group_by=service

p95:                      ${
    aggregateP95 !== null
      ? aggregateP95.toFixed(2) + " ms"
      : "N/A"
  }

Aggregation failed rate:  ${
    aggregateFailed !== null
      ? (aggregateFailed * 100).toFixed(4) + "%"
      : "N/A"
  }

p95 < 1 second:           ${
    aggregateP95 !== null && aggregateP95 < 1000
      ? "PASS"
      : "FAIL"
  }

No failed aggregation:   ${
    aggregateFailed === 0
      ? "PASS"
      : "FAIL"
  }


============================================================
`;
  
  return {
    stdout: output,
    "tests/results/performance-summary.json":
      JSON.stringify(data, null, 2),
  };
}
