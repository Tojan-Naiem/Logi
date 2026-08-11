import http from "k6/http";
import { check } from "k6";

export const options = {
  scenarios: {
    pre_aggregation: {
      executor: "constant-vus",
      vus: 10,
      duration: "30s",
      exec: "preAggregation",
    },

    /*
    raw_fallback: {
      executor: "constant-vus",
      vus: 10,
      duration: "30s",
      startTime: "35s",
      exec: "rawFallback",
    },
    */
  },

  thresholds: {
    "http_req_duration{type:pre}": ["p(95)<1000"],

    /*
    "http_req_duration{type:raw}": ["p(95)<1000"],
    */

    http_req_failed: ["rate==0"],
  },
};

const since = "2026-08-01T00:00:00.000Z";
const until = "2026-08-09T00:00:00.000Z";

function request(params, type) {
  const url =
    `http://localhost:8080/logs/aggregate` +
    `?since=${encodeURIComponent(since)}` +
    `&until=${encodeURIComponent(until)}` +
    params;

  const res = http.get(url, {
    tags: {
      type,
    },
  });

  check(res, {
    "status is 200": (r) => r.status === 200,
    "returns buckets": (r) => {
      try {
        return Array.isArray(r.json().buckets);
      } catch {
        return false;
      }
    },
  });
}

export function preAggregation() {
  request(
    "&bucket=1h&group_by=service",
    "pre",
  );
}

/*
export function rawFallback() {
  request(
    "&bucket=1h&group_by=service&q=database",
    "raw",
  );
}
*/
