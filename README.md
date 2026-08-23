# Logi

Logi is a high-throughput structured log ingestion, query, and aggregation service built with TypeScript, Express, PostgreSQL, Drizzle ORM, and Nginx. It accepts partially valid batches, persists accepted logs with PostgreSQL binary `COPY`, supports combinable filters and cursor pagination, maintains minutely rollups, and removes expired data through daily partitions.

PostgreSQL is the authoritative store for every read and write. Logi does not acknowledge an ingestion request until its accepted entries have committed successfully.

## Architecture

```mermaid
flowchart LR
    Client[Clients / load generator] --> Nginx[Nginx :8080]
    Nginx -->|POST /logs| Ingest[Ingestion process :8081]
    Nginx -->|GET /logs| Query[Query process :8082]
    Nginx -->|GET /logs/aggregate| Query
    Nginx -->|GET /health| Ingest
    Ingest --> Validate[Per-entry validation]
    Validate --> Buffer[Bounded request-aware buffer]
    Buffer --> Binary[Pre-sized binary COPY chunks]
    Binary --> Postgres[(PostgreSQL)]
    Buffer --> Rollup[Minutely rollup buffer]
    Rollup --> RollupTable[(logs_minutely)]
    Query --> RawQuery[Filtered cursor queries]
    Query --> Aggregate[Rollup or raw aggregation]
    RawQuery --> Postgres
    Aggregate --> Postgres
    Scheduler[Partition and retention jobs] --> Postgres
```

One application container runs three supervised processes:

- Nginx exposes port `8080` and routes reads and writes independently.
- The ingestion process validates, batches, persists, and acknowledges logs on port `8081`.
- The query process serves the dashboard and query endpoints on port `8082`.

The process manager waits for both internal services before exposing Nginx. Migrations, load-generator API-key seeding, partition preparation, and dependency readiness complete before the public service reports healthy.

## Documentation

The [documentation index](docs/index.md) links to the complete project documentation:

- [Architecture overview](docs/architecture/overview.md)
- [Ingestion architecture](docs/architecture/ingestion.md)
- [Raw-log query architecture](docs/architecture/querying.md)
- [Aggregation architecture](docs/architecture/aggregation.md)
- [Authentication architecture](docs/architecture/authentication.md)
- [Storage and retention](docs/architecture/storage.md)
- [Runtime and data-flow diagrams](docs/diagrams/)
- [API reference](docs/api/)
- [Operations guides](docs/operations/)
- [Architecture decision records](docs/decisions/)
- [Contributing guide](docs/contributing.md)

### Ingestion flow

1. Validate the top-level batch and each entry independently.
2. Return rejection indexes and reasons without discarding valid entries.
3. Add accepted entries to a bounded in-memory queue while preserving request boundaries.
4. Flush complete requests in batches after 6,000 rows or 50 ms, whichever occurs first.
5. Encode up to 1,000 rows per pre-sized PostgreSQL binary COPY chunk.
6. Resolve only the requests included in a successful COPY operation.
7. Return HTTP `200` after durable PostgreSQL persistence.

The queue rejects excess work with HTTP `503` and `Retry-After` when `LOG_MAX_PENDING_ROWS` is exceeded. It never returns `200` for data that exists only in memory.

## Quick start

Requirements:

- Docker with Docker Compose
- Port `8080` available

Start the complete system with zero configuration:

```bash
docker compose up --build
```

Check readiness:

```bash
curl http://localhost:8080/health
```

Stop the system and remove its database volume:

```bash
docker compose down --volumes
```

No `.env` file is required. To customize configuration:

```bash
cp .env.example .env
docker compose up --build
```

## API

### `GET /health`

Public readiness endpoint. It returns `200` only after migrations have run, PostgreSQL is reachable, and the service can accept traffic.

```bash
curl http://localhost:8080/health
```

```json
{
  "status": "healthy",
  "dependencies": {
    "postgres": "up"
  }
}
```

### `POST /logs`

The endpoint always accepts a JSON batch, including a batch containing one entry.

```bash
curl -X POST http://localhost:8080/logs \
  -H 'Content-Type: application/json' \
  -d '{
    "logs": [
      {
        "timestamp": "2026-07-20T14:32:01.123Z",
        "level": "error",
        "service": "checkout",
        "message": "payment declined",
        "attributes": {
          "user_id": "42",
          "region": "eu-west",
          "retries": 3
        }
      }
    ]
  }'
```

Validation rules:

- `timestamp`: required ISO 8601 string, no more than five minutes in the future.
- `level`: one of `debug`, `info`, `warn`, or `error`.
- `service`: required non-empty string.
- `message`: required non-empty string.
- `attributes`: optional flat object containing only string, number, or boolean values.

HTTP `200` is returned when at least one entry is accepted:

```json
{
  "accepted": 1,
  "rejected": [
    {
      "index": 1,
      "reason": "level must be one of: debug, info, warn, error"
    }
  ]
}
```

HTTP `400` is returned for malformed JSON, an invalid top-level structure, or a batch with no valid entries.

### `GET /logs`

All filters are optional and freely combinable:

| Parameter    | Behavior                                    |
| ------------ | ------------------------------------------- |
| `service`    | Exact service match                         |
| `level`      | Exact level match                           |
| `since`      | Inclusive ISO 8601 lower timestamp bound    |
| `until`      | Exclusive ISO 8601 upper timestamp bound    |
| `attr.<key>` | Attribute equality compared as text         |
| `q`          | Case-insensitive message substring          |
| `limit`      | Result count, default `100`, maximum `1000` |
| `cursor`     | Opaque cursor returned by the previous page |

```bash
curl 'http://localhost:8080/logs?service=checkout&level=error&attr.region=eu-west&limit=100'
```

Results are ordered by `(timestamp DESC, id DESC)`, which makes pagination deterministic even when timestamps are identical.

```json
{
  "logs": [
    {
      "id": 42,
      "timestamp": "2026-07-20T14:32:01.123Z",
      "level": "error",
      "service": "checkout",
      "message": "payment declined",
      "attributes": {
        "user_id": "42"
      }
    }
  ],
  "next_cursor": null
}
```

Invalid timestamps, ranges, levels, limits, attributes, and cursors return HTTP `400` with `{ "error": "<description>" }`.

### `GET /logs/aggregate`

Required parameters are `since`, `until`, and `bucket`. Supported buckets are `1m`, `5m`, `1h`, and `1d`. Optional `group_by` values are `service` and `level`. The endpoint also supports `service`, `level`, `attr.<key>`, and `q` filters.

```bash
curl 'http://localhost:8080/logs/aggregate?since=2026-07-20T14:00:00Z&until=2026-07-20T15:00:00Z&bucket=1m&group_by=service'
```

```json
{
  "buckets": [
    {
      "start": "2026-07-20T14:00:00.000Z",
      "group": "checkout",
      "count": 118
    }
  ]
}
```

Results are ordered by bucket start ascending. `group` is `null` when `group_by` is omitted.

## Schema and index design

### `logs`

| Column       | Type            | Purpose                                        |
| ------------ | --------------- | ---------------------------------------------- |
| `id`         | `bigserial`     | Deterministic tie-breaker and cursor component |
| `timestamp`  | `timestamptz`   | Event time and daily partition key             |
| `level`      | PostgreSQL enum | Constrained log severity                       |
| `service`    | `text`          | Exact service filtering and grouping           |
| `message`    | `text`          | Log message and substring filtering            |
| `attributes` | `jsonb`         | Flexible flat metadata                         |

The table is range-partitioned by `timestamp` into daily partitions. Its primary key is `(timestamp, id)`, matching deterministic pagination and allowing PostgreSQL partition pruning for time-bounded queries.

Secondary raw-log indexes were deliberately removed after measurement because maintaining service, level, and JSONB indexes reduced ingestion throughput under the project’s CPU and memory limits. This favors the required high-volume write path and time-bounded access. Attribute and message searches over broad ranges are consequently more expensive and are documented as a limitation.

### `logs_minutely`

Pre-aggregated counts use the primary key `(bucket_start, service, level)`. Aggregation queries without message or attribute filters read this compact table and combine minute rows into `1m`, `5m`, `1h`, or `1d` buckets. Queries containing `q` or `attr.*` fall back to the authoritative raw logs because those dimensions are not represented in the rollup.

### `api_keys`

API keys contain a unique name, unique SHA-256 key hash, scope array, and creation timestamp. Plaintext credentials are never stored. Unique constraints support idempotent load-generator key seeding and hashed credential lookup.

## Attribute storage strategy

Attributes are stored in PostgreSQL `jsonb` because their keys vary between services. Validation restricts values to a flat set of strings, numbers, and booleans, preventing ambiguous nested-query behavior.

Attribute filters use parameterized PostgreSQL extraction:

```sql
attributes ->> $key = $value
```

This compares values using the API contract's string semantics and keeps dynamic keys out of SQL text. A GIN index is intentionally not maintained because benchmark measurements favored ingestion throughput; attribute-heavy installations can add a targeted expression or GIN index after measuring their own workload.

## Retention and partitioning

`LOG_RETENTION_DAYS` defaults to `30` and must be a positive integer.

- The ingestion process ensures the current daily partition exists during startup.
- At `03:00` UTC each day, the scheduler prepares partitions for the following 30 days.
- At `03:10` UTC, retention drops expired daily partitions instead of issuing a large raw-table delete.
- Matching expired rows are deleted from `logs_minutely` and the `logs_default` fallback partition.

Dropping partitions avoids long-running deletes, reduces table bloat, and minimizes disruption to active ingestion.

## Optional features

All optional features are additive. A plain `docker compose up` keeps the required API unauthenticated and compatible with the load generator.

| Feature                       | Default  | Configuration                 |
| ----------------------------- | -------- | ----------------------------- |
| Scoped API-key authentication | Disabled | `AUTH_ENABLED=false`          |
| Load-generator key seeding    | Unset    | `LOADGEN_API_KEY`             |
| Successful API-key cache      | Enabled  | `AUTH_CACHE_ENABLED=true`     |
| Browser log dashboard         | Enabled  | Open `http://localhost:8080/` |
| Minutely pre-aggregation      | Enabled  | No configuration required     |
| Bounded backpressure          | Enabled  | `LOG_MAX_PENDING_ROWS`        |

### API-key authentication

Enable authentication and seed a full-access benchmark key:

```bash
AUTH_ENABLED=true \
LOADGEN_API_KEY='replace-with-a-random-secret' \
docker compose up --build
```

Use the key with either data API:

```bash
curl -H 'Authorization: Bearer replace-with-a-random-secret' \
  http://localhost:8080/logs
```

- `/health` is always public.
- Missing or invalid credentials return `401`.
- Valid keys without the required `ingest` or `query` scope return `403`.
- When authentication is disabled, unknown authorization headers are ignored.
- When authentication is enabled without `LOADGEN_API_KEY`, the service remains healthy but seeds no key.
- Successful lookups use a bounded per-process TTL/LRU cache keyed by SHA-256 hash. Invalid keys are not cached, and concurrent misses for one hash share one database lookup.
- Cached permissions can remain valid until `AUTH_CACHE_TTL_SECONDS` expires; seeded-key changes invalidate the previous local entry immediately.

## Configuration

| Variable                 | Default             | Description                                                  |
| ------------------------ | ------------------- | ------------------------------------------------------------ |
| `APP_PORT`               | `8080`              | Host port mapped to the public API                           |
| `DB_HOST`                | `postgres`          | PostgreSQL Compose hostname                                  |
| `DB_PORT`                | `5432`              | PostgreSQL port                                              |
| `DB_USER`                | `postgres`          | Database user used by Compose defaults                       |
| `DB_PASSWORD`            | `postgres`          | Database password used by Compose defaults                   |
| `DB_NAME`                | `Logi`              | Database name                                                |
| `DB_URL`                 | Derived Compose URL | Application connection string                                |
| `LOG_BATCH_MAX_SIZE`     | `6000`              | Maximum normal COPY boundary; oversized requests stay atomic |
| `LOG_FLUSH_INTERVAL_MS`  | `50`                | Maximum time before queued requests begin flushing           |
| `LOG_MAX_PENDING_ROWS`   | `200000`            | Backpressure boundary for queued and in-flight rows          |
| `LOG_RETENTION_DAYS`     | `30`                | Number of days retained                                      |
| `LOG_SUCCESS_REQUESTS`   | `false`             | Enable successful-request logging                            |
| `AUTH_ENABLED`           | `false`             | Enable API-key authentication                                |
| `LOADGEN_API_KEY`        | unset               | Idempotently seeded key with `ingest` and `query` scopes     |
| `AUTH_CACHE_ENABLED`     | `true`              | Cache successful lookups when authentication is used         |
| `AUTH_CACHE_TTL_SECONDS` | `60`                | Cache lifetime and maximum permission-revocation delay       |
| `AUTH_CACHE_MAX_ENTRIES` | `1000`              | Maximum valid keys cached by each application process        |

## Performance results

The following result was measured with `@foothill/logs-benchmark` using the full platform-equivalent run on August 22, 2026.

### Test environment

| Item                             | Value                       |
| -------------------------------- | --------------------------- |
| Docker engine                    | Ubuntu 24.04.4 LTS          |
| Host capacity reported by Docker | 8 CPUs, 15 GiB RAM          |
| Measured machine speed           | `0.52x` benchmark reference |
| Application limit                | `0.5 CPU`, `256 MB`         |
| PostgreSQL limit                 | `1 CPU`, `1 GB`             |
| Load-generator allocation        | `4 CPUs`, `1 GB`            |
| Seeded dataset                   | 1,000,000 rows              |
| Ingestion batch size             | 100 logs/request            |
| Primary offered load             | 15,000 logs/s               |
| Flush interval                   | 50 ms                       |

### Full benchmark

| Category    |                     Result |
| ----------- | -------------------------: |
| Correctness | `15.0 / 15` — 15/15 checks |
| Performance |                `45.0 / 50` |
| Queries     |                `14.7 / 15` |
| Reliability |                `20.0 / 20` |
| **Total**   |           **`94.7 / 100`** |

| Scenario metric           |                  Result |
| ------------------------- | ----------------------: |
| Load throughput           |      `14,999.17 logs/s` |
| Load error rate           |                    `0%` |
| Load p95 latency          |              `90.81 ms` |
| Load accepted / visible   | `1,799,900 / 1,799,900` |
| Stress throughput         |         `19,658 logs/s` |
| Stress p95 latency        |           `3,374.68 ms` |
| Stress accepted / visible | `2,948,700 / 2,948,700` |
| Primary aggregate p95     |                 `16 ms` |
| Eventual consistency      |       `4 / 4` scenarios |
| Scenario completion       |                 `4 / 4` |

The load stage scheduled every iteration and was neither generator- nor service-limited. During stress, k6 could not start 2,012 scheduled iterations; the report classified that stage as generator-limited and not service-limited. The result was 142 logs/s below the benchmark's first sustained-throughput bonus threshold.

The benchmark enforced the resource limits shown above. Peak per-container telemetry was not captured by this report; `scripts/monitor.sh` is available for collecting CPU and memory samples during a separate run.

Run the same full benchmark:

```bash
AUTH_ENABLED=false \
LOADGEN_API_KEY= \
LOG_FLUSH_INTERVAL_MS=50 \
GENERATOR_CPUS=4 \
npm run benchmark:full
```

Reports are written to the ignored `benchmark-results/` directory.

### Benchmark tooling

```bash
npm run benchmark:quick    # shortened load and stress run
npm run benchmark:flush    # sequential flush-interval comparison
npm run benchmark:full     # full platform-equivalent run
npm run benchmark:summary  # tabular JSON report comparison
```

Useful overrides include `GENERATOR_CPUS`, `BENCHMARK_SEED`, `DURATION_SCALE`, `DATASET_SIZE`, `SCENARIOS`, `FLUSH_INTERVALS`, `RESULTS_DIR`, and `OUTPUT_FILE`.

### Bottlenecks and optimizations

Measured bottlenecks included PostgreSQL commit frequency, per-row buffer allocation, rollup timestamp allocation, and load-generator contention on slower hosts.

Applied optimizations:

- Request-aware bounded batching with a measured 50 ms group-commit window.
- PostgreSQL binary COPY instead of individual inserts.
- One pre-sized buffer per 1,000-row COPY chunk instead of per-row buffers and repeated concatenation.
- Minutely pre-aggregation for common aggregation requests.
- Numeric minute keys that avoid per-log `Date` and ISO-string allocation.
- One timestamp parse per validation pass and one clock reading per request batch.
- Separate ingestion and query event loops behind Nginx.
- Daily partition pruning and retention through partition drops.

An isolated 300,000-row encoder benchmark reduced binary serialization time from `513.6 ms` to `259.3 ms` (`1.98x`). An isolated 1.2-million-row rollup benchmark reduced accumulation time from `1,529 ms` to `490.2 ms` (`3.12x`) while preserving all groups and counts.

## Testing and CI

Install dependencies and run local validation:

```bash
npm ci
npm run format:check
npm run lint
npm test
docker compose config --quiet
```

Run API contract or Docker smoke tests against a running stack:

```bash
npm run test:contract
npm run test:smoke
```

GitHub Actions runs formatting, linting, unit tests, Compose validation, and Docker smoke tests. Smoke tests run twice:

- `AUTH_ENABLED=false`, with anonymous access to all required endpoints.
- `AUTH_ENABLED=true`, with a seeded bearer token plus unauthorized-request checks.

## Project structure

```text
src/
├── auth/              API-key parsing and feature configuration
├── controllers/       HTTP request and response handling
├── db/                Schema, migrations, queries, and binary COPY encoding
├── jobs/              Partition creation and retention
├── middlewares/       Authentication and JSON/error handling
├── routes/            Required API route definitions
├── services/          Ingestion buffering and application services
├── utils/             Cursor and attribute-query helpers
├── validation/        Handwritten request validation
├── worker/            Minutely rollup accumulation and flushing
├── index.ts           Role-aware Express server startup
└── process-manager.ts Process supervision and Nginx startup

nginx/                 Public routing and read/write isolation
public/                Optional browser dashboard
scripts/benchmark/     Reproducible benchmark runners and summaries
tests/api/              Contract and smoke tests
tests/k6/               Custom performance test
tests/unit/             Focused unit and regression tests
```

## Known limitations

- The ingestion buffer is intentionally in memory. A process crash can discard uncommitted requests, but those requests have not received HTTP `200` and can be retried safely.
- A single COPY connection preserves simple ordering and durability but limits database-write parallelism during extreme sustained stress.
- Horizontal scaling and an external durable queue are not configured; all application roles share one constrained container.
- Broad message and attribute searches fall back to raw partitions and have no trigram or JSONB index, prioritizing benchmark ingestion throughput over ad hoc search speed.
- Rollup visibility is eventually consistent because counts flush periodically; raw logs are committed before ingestion acknowledgment.
- Local performance scores vary with host core speed, thermal behavior, and k6 scheduling. Correctness results are portable; performance results should only be compared on the same machine.
- The dashboard is intentionally lightweight and does not provide administration, alerting, or live-tail streaming.

## Design trade-offs

Logi favors correctness and predictable behavior under constrained resources:

- It accepts partial batches but never partially acknowledges uncommitted data.
- It uses bounded memory and explicit backpressure instead of accepting unlimited work.
- It avoids write-amplifying secondary indexes while retaining deterministic time-based access.
- It uses pre-aggregation for common queries and raw data for filters that require full fidelity.
- It keeps authentication disabled by default so optional security never breaks the required contract.
