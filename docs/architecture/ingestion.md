# Ingestion architecture

`POST /logs` is routed by Nginx to the ingestion process on port `8081`.

## Flow

1. Optional API-key middleware checks the `ingest` scope.
2. The controller verifies the top-level `{ "logs": [...] }` structure.
3. Every entry is validated independently using one request-level clock reading.
4. Invalid entries are reported by index; valid entries continue.
5. Accepted entries enter the bounded, request-aware `LogBuffer`.
6. The buffer flushes at `LOG_BATCH_MAX_SIZE` rows or after `LOG_FLUSH_INTERVAL_MS`.
7. Complete requests are encoded into pre-sized PostgreSQL binary COPY chunks.
8. Included requests resolve only after COPY succeeds.
9. The controller returns accepted and rejected counts.

The detailed sequence is in the [ingestion flow diagram](../diagrams/ingestion-flow.md).

## Request boundaries

Multiple HTTP requests may share a COPY operation, but a request is never split between normal persistence batches. A single request larger than the configured boundary remains atomic.

## Backpressure

`LOG_MAX_PENDING_ROWS` includes queued and in-flight rows. If accepting another request would exceed it, the request receives `503` and `Retry-After: 1`. This prevents unbounded memory growth and avoids acknowledging data that cannot be handled.

## Durability

The in-memory buffer is a batching mechanism, not the system of record. HTTP `200` is returned only after the raw rows have been written to PostgreSQL. A crash can terminate unacknowledged requests, which clients may safely retry.

## Rollups

After a raw COPY succeeds, the same logs are accumulated into an in-memory minutely rollup map and periodically upserted into `logs_minutely`. This makes rollup visibility eventually consistent. A hard crash between raw persistence and rollup flushing can leave a rollup gap; durable rollup reconciliation is a known future improvement.
