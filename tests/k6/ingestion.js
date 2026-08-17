import http from "k6/http";
import { check } from "k6";
import { Counter } from "k6/metrics";

const BASE_URL = __ENV.BASE_URL || "http://localhost:8080";
const BATCH_SIZE = Number(__ENV.BATCH_SIZE || 100);
const TARGET_LOGS_PER_SECOND = Number(__ENV.TARGET_LOGS_PER_SECOND || 15000);
const TEST_DURATION = __ENV.TEST_DURATION || "60s";
const REQUEST_RATE = TARGET_LOGS_PER_SECOND / BATCH_SIZE;
const TEST_DURATION_SECONDS = durationInSeconds(TEST_DURATION);
const EXPECTED_LOGS = TARGET_LOGS_PER_SECOND * TEST_DURATION_SECONDS;
const PRE_ALLOCATED_VUS = Number(
  __ENV.PRE_ALLOCATED_VUS || Math.ceil(REQUEST_RATE * 1.5),
);
const MAX_VUS = Number(__ENV.MAX_VUS || Math.max(300, PRE_ALLOCATED_VUS));

if (!Number.isInteger(REQUEST_RATE)) {
  throw new Error("TARGET_LOGS_PER_SECOND must be divisible by BATCH_SIZE");
}

const acceptedLogs = new Counter("accepted_logs");

export const options = {
  scenarios: {
    ingestion: {
      executor: "constant-arrival-rate",
      rate: REQUEST_RATE,
      timeUnit: "1s",
      duration: TEST_DURATION,
      preAllocatedVUs: PRE_ALLOCATED_VUS,
      maxVUs: MAX_VUS,
    },
  },

  thresholds: {
    http_req_failed: ["rate==0"],
    checks: ["rate==1"],
    dropped_iterations: ["count==0"],
    accepted_logs: [`count>=${EXPECTED_LOGS}`],
  },
};

const logs = [];

for (let i = 0; i < BATCH_SIZE; i++) {
  logs.push({
    timestamp: new Date().toISOString(),
    level: "info",
    service: `service-${i % 10}`,
    message: `load test log ${i}`,
    attributes: {
      user_id: String(i),
    },
  });
}

const payload = JSON.stringify({ logs });

export default function () {
  const res = http.post(`${BASE_URL}/logs`, payload, {
    headers: {
      "Content-Type": "application/json",
    },
    timeout: "10s",
    tags: { type: "ingest" },
  });

  const validResponse = check(res, {
    "status is 200": (r) => r.status === 200,
    "accepted complete batch": (r) => {
      try {
        return r.json().accepted === BATCH_SIZE;
      } catch {
        return false;
      }
    },
  });

  if (validResponse) acceptedLogs.add(BATCH_SIZE);
}

export function handleSummary(data) {
  const accepted = data.metrics.accepted_logs?.values?.count || 0;
  const failedRate = data.metrics.http_req_failed?.values?.rate || 0;
  const dropped = data.metrics.dropped_iterations?.values?.count || 0;
  const requestCount = data.metrics.http_reqs?.values?.count || 0;
  const maxLatencyMs = data.metrics.http_req_duration?.values?.max || 0;
  const p95LatencyMs = data.metrics.http_req_duration?.values?.["p(95)"] || 0;
  const logsPerSecond = accepted / TEST_DURATION_SECONDS;
  const passed = accepted >= EXPECTED_LOGS && failedRate === 0 && dropped === 0;

  const report = `
============================================================
LOGI INGESTION TEST
============================================================
Target logs/sec:       ${TARGET_LOGS_PER_SECOND}
Batch size:            ${BATCH_SIZE}
Target requests/sec:   ${REQUEST_RATE}
Duration:              ${TEST_DURATION}

Requests completed:    ${requestCount}
Logs accepted:         ${accepted}
Actual logs/sec:       ${logsPerSecond.toFixed(2)}
Failed request rate:   ${(failedRate * 100).toFixed(4)}%
Dropped iterations:    ${dropped}
HTTP p95 latency:      ${p95LatencyMs.toFixed(2)} ms
HTTP max latency:      ${maxLatencyMs.toFixed(2)} ms

Result:                ${passed ? "PASS" : "FAIL"}
============================================================
`;

  return {
    stdout: report,
    "tests/results/ingestion-summary.json": JSON.stringify(data, null, 2),
  };
}

function durationInSeconds(duration) {
  const match = /^(\d+)(s|m)$/.exec(duration);
  if (!match) throw new Error("TEST_DURATION must use seconds or minutes");
  return Number(match[1]) * (match[2] === "m" ? 60 : 1);
}
