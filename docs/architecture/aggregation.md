# Aggregation architecture

`GET /logs/aggregate` supports the raw-query filters plus a required time range and bucket size. It chooses its database source from the requested filters.

```text
No q or attr.* filters → logs_minutely
q or attr.* present    → raw logs
```

The [aggregation flow diagram](../diagrams/aggregation-flow.md) shows this decision.

## Rollup path

`logs_minutely` stores counts grouped by minute, service, and level. PostgreSQL `date_bin` combines those rows into `1m`, `5m`, `1h`, or `1d` response buckets. Service and level filters can be applied directly to the rollup table.

This is the primary fast path and avoids scanning individual log messages.

## Raw path

Message and arbitrary attribute dimensions are not represented in the rollup. Requests containing `q` or `attr.*` therefore aggregate the raw `logs` table to preserve correct semantics.

## Grouping and output

`group_by` may be `service` or `level`. Without grouping, the response sets `group` to `null`. Results are ordered by bucket start ascending, and empty buckets may be omitted.

## Consistency

Raw logs are durable before the ingestion response, while rollups flush periodically. A newly accepted log may therefore appear in `GET /logs` before it appears on the rollup aggregation path. The project target permits data to become queryable within 20 seconds; the rollup flusher normally operates much sooner.
