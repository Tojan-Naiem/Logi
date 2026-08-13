import http from "k6/http";
import { check } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:8080";

const BATCH_SIZE = Number(__ENV.BATCH_SIZE || 100);
const TARGET_LOGS_PER_SECOND = Number(__ENV.TARGET_LOGS_PER_SECOND || 15000);
const LOAD_TEST_REQUESTS_PER_SECOND = TARGET_LOGS_PER_SECOND / BATCH_SIZE;
const TEST_DURATION = __ENV.TEST_DURATION || "60s";
const PRE_ALLOCATED_VUS = Number(__ENV.PRE_ALLOCATED_VUS || 150);
const MAX_VUS = Number(__ENV.MAX_VUS || 300);

export const options = {
  scenarios: {
    ingestion: {
      executor: "constant-arrival-rate",

      rate: LOAD_TEST_REQUESTS_PER_SECOND,
      timeUnit: "1s",
      duration: TEST_DURATION,

      preAllocatedVUs: PRE_ALLOCATED_VUS,
      maxVUs: MAX_VUS,

      exec: "ingestion",
    },
  },

  thresholds: {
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
        } catch {
          return false;
        }
      },
    },
    {
      type: "ingest",
    }
  );
}
