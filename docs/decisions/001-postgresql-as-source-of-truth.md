# ADR 001: PostgreSQL as the source of truth

## Status

Accepted.

## Context

The service must ingest and query more than one million structured logs under strict resource limits. The project contract requires PostgreSQL to remain authoritative for reads and writes even when additional infrastructure is introduced.

## Decision

Persist accepted raw logs in PostgreSQL before returning HTTP `200`. Query raw records and derived rollups from PostgreSQL. Keep the application buffer transient and use no separate durable queue in the default topology.

## Alternatives considered

- RabbitMQ between the API and a worker.
- A disk-backed application WAL.
- A second search datastore.
- Returning success after in-memory acceptance.

## Consequences

The design has fewer moving parts, preserves clear acknowledgment semantics, and remains compatible with the evaluation limits. PostgreSQL availability and write capacity directly affect ingestion, and unacknowledged requests must be retried by clients.
