import http from "k6/http";
import { check } from "k6";

const BASE_URL = "http://localhost:8080";

const BATCH_SIZE = 100;

const TARGET_LOGS_PER_SECOND = 15000;
const TARGET_REQUESTS_PER_SECOND =
  TARGET_LOGS_PER_SECOND / BATCH_SIZE;

const LOAD_TEST_REQUESTS_PER_SECOND = 200;
const REQUESTED_LOGS_PER_SECOND =
  LOAD_TEST_REQUESTS_PER_SECOND * BATCH_SIZE;
  

const TEST_DURATION = "60s";

export const options = {
  scenarios: {
    ingestion: {
      executor: "constant-arrival-rate",

      // 150 requests/sec × 100 logs = 15,000 logs/sec
      rate: 200,
      timeUnit: "1s",

      duration: TEST_DURATION,

      preAllocatedVUs: 150,
maxVUs: 300,

      exec: "ingestion",
    },
  },

  thresholds: {
    // Absolutely no failed ingestion requests
    "http_req_failed{type:ingest}": ["rate==0"],
  },
};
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
      retries: index % 4,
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

const PAYLOAD = createBatch();

const PARAMS = {
  headers: {
    "Content-Type": "application/json",
  },

  tags: {
    type: "ingest",
  },

  // Avoid requests hanging forever
  timeout: "10s",
};

export function ingestion() {
  const res = http.post(
    `${BASE_URL}/logs`,
    PAYLOAD,
    PARAMS
  );

  check(
    res,
    {
      "status is 200": (r) => r.status === 200,

      "accepted logs > 0": (r) => {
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
}

export function handleSummary(data) {
  const reqs = data.metrics.http_reqs;
  const failed = data.metrics["http_req_failed{type:ingest}"];

  const actualRequestsPerSecond =
    reqs?.values?.rate ?? 0;

  const actualLogsPerSecond =
    actualRequestsPerSecond * BATCH_SIZE;

  const failedRate =
    failed?.values?.rate ?? 0;

  const output = `
============================================================
LOGI INGESTION PERFORMANCE TEST
============================================================

Target:
  Logs/sec:          ${TARGET_LOGS_PER_SECOND}
  Batch size:        ${BATCH_SIZE}
  Requests/sec:      ${TARGET_REQUESTS_PER_SECOND}

Actual:
  Requests/sec:      ${actualRequestsPerSecond.toFixed(2)}
  Logs/sec:          ${actualLogsPerSecond.toFixed(2)}

Failed requests:
  Rate:              ${(failedRate * 100).toFixed(4)}%

------------------------------------------------------------

15,000 logs/sec:
  ${
    actualLogsPerSecond >= TARGET_LOGS_PER_SECOND
      ? "PASS"
      : "FAIL"
  }

No failed requests:
  ${
    failedRate === 0
      ? "PASS"
      : "FAIL"
  }

============================================================
`;

  return {
    stdout: output,
    "tests/results/ingestion-summary.json":
      JSON.stringify(data, null, 2),
  };
}