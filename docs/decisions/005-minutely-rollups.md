# ADR 005: Maintain minutely aggregation rollups

## Status

Accepted, with crash-reconciliation limitations documented.

## Context

Aggregation must remain below one second p95 while ingestion is active and the raw table contains more than one million rows.

## Decision

Maintain `logs_minutely` counts grouped by minute, service, and level. Use the rollup for aggregation requests that do not need message or attribute dimensions. Fall back to raw logs when those filters are present.

## Alternatives considered

- Aggregate raw logs for every request.
- Materialized views refreshed on a fixed schedule.
- Cache complete HTTP responses.
- Store every possible attribute dimension in rollups.

## Consequences

Common aggregations are fast and compact while arbitrary filters remain correct through raw fallback. Rollups are eventually consistent and add write work. The current in-memory accumulation path can lose derived counts during a hard crash after raw persistence; a durable dirty-bucket reconciler is a future improvement.
