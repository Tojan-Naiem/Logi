# ADR 006: Isolate ingestion and queries behind Nginx

## Status

Accepted.

## Context

CPU-heavy validation, serialization, and query work share one constrained application container. Running every endpoint on one Node.js event loop allows expensive reads to interfere with ingestion responsiveness.

## Decision

Run separate ingestion and query Node.js processes. Use a process manager to supervise them and start Nginx only after both report healthy. Route public traffic through port `8080` by endpoint and HTTP method.

## Alternatives considered

- One Express process for all traffic.
- Multiple application containers behind an external load balancer.
- Node.js cluster workers sharing every endpoint.

## Consequences

Ingestion and query event loops are isolated while the required single application container and port remain intact. The two processes still share the same CPU and memory limit. Nginx performs routing, not true horizontal load balancing, and process-local state such as API-key caches is duplicated.
