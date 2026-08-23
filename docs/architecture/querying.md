# Raw-log query architecture

`GET /logs` is routed to the query process on port `8082` and always reads the authoritative partitioned `logs` table.

## Flow

1. Optional API-key middleware checks the `query` scope.
2. Query validation checks level, timestamps, range, limit, and cursor types.
3. `attr.*` parameters are extracted as attribute equality filters.
4. The opaque cursor is decoded into timestamp and ID components.
5. The query layer builds parameterized conditions for every supplied filter.
6. PostgreSQL applies partition pruning when a time range is present.
7. Rows are ordered by `timestamp DESC, id DESC` and fetched with `limit + 1`.
8. The extra row determines whether `next_cursor` should be returned.

See the [query flow diagram](../diagrams/query-flow.md).

## Supported filters

`service`, `level`, `since`, `until`, `attr.<key>`, `q`, `limit`, and `cursor` may be combined freely. Attribute values are compared through JSONB text extraction, and message search uses case-insensitive substring matching.

## Deterministic pagination

Timestamp alone is not unique. The cursor therefore contains both the final row's timestamp and ID, matching the database ordering and preventing gaps or duplicates when timestamps are identical.

## Performance trade-off

Broad attribute and substring searches do not have dedicated raw-table indexes. This reduces ingestion write amplification but makes unbounded ad hoc searches more expensive. Time-bounded queries benefit from daily partition pruning.
