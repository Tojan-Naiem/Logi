# ADR 004: Use bounded PostgreSQL binary COPY ingestion

## Status

Accepted.

## Context

The baseline requires at least 15,000 logs per second with only 0.5 application CPU and 1 PostgreSQL CPU. Individual inserts and excessive commit frequency consume too much parsing and transaction overhead.

## Decision

Group complete HTTP requests in a bounded in-memory buffer and persist them through PostgreSQL binary COPY. Encode rows into pre-sized chunks, preserve request boundaries, and acknowledge only requests included in a successful COPY.

## Alternatives considered

- One INSERT per row.
- Multi-row INSERT statements.
- Asynchronous acknowledgment before persistence.
- RabbitMQ-backed workers.

## Consequences

The design provides high throughput and clear durability semantics with one database write connection. Binary framing and batching logic are more complex and require focused tests. A single COPY connection limits write parallelism during extreme stress but avoids connection and lock contention under the benchmark limits.
