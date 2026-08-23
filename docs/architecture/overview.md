# Architecture overview

Logi is a structured-log ingestion and query service built around one authoritative PostgreSQL database. A single resource-limited application container runs Nginx and two Node.js processes: one handles ingestion and lifecycle jobs, and the other handles queries and the browser dashboard.

```mermaid
flowchart LR
    C[Clients] --> N[Nginx :8080]
    N -->|POST /logs| I[Ingestion :8081]
    N -->|GET /logs and aggregate| Q[Query :8082]
    N -->|GET /health| I
    N -->|Dashboard| Q
    I -->|Binary COPY| P[(PostgreSQL)]
    I -->|Rollup upserts| P
    Q -->|Raw and aggregate queries| P
```

## Responsibilities

- Nginx exposes the required port and routes traffic by endpoint and method.
- The ingestion process runs migrations, seeds the optional load-generator key, validates batches, applies backpressure, writes raw logs, maintains rollups, and runs partition and retention jobs.
- The query process serves static dashboard assets, raw-log queries, cursor pagination, and aggregation queries.
- PostgreSQL stores raw logs, minutely rollups, API-key hashes, and partition metadata.

This topology isolates ingestion and query event loops, but it is not horizontal scaling: both processes share one container and its CPU and memory limits.

## Dependency direction

```text
routes → controllers → services → db/queries → PostgreSQL
```

Validation, authentication, errors, jobs, and utilities remain separate supporting modules. See the [container diagram](../diagrams/container-architecture.md) for the full runtime view.

## Guarantees and trade-offs

- A successful ingestion response is sent only after raw logs have been persisted.
- Buffer capacity is bounded; overload returns `503` with `Retry-After`.
- Raw queries are authoritative and deterministically paginated.
- Common aggregations use a compact rollup; message and attribute aggregations use raw logs.
- Secondary raw-log indexes were removed after measurement to favor sustained ingestion.
- Authentication is optional and disabled by default so the required contract needs no configuration.
