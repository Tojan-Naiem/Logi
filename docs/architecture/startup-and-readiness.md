# Startup and readiness

Docker Compose starts PostgreSQL first and waits for `pg_isready`. It then starts the application container's process manager.

The manager launches ingestion and query processes concurrently but does not expose Nginx until both internal `/health` checks return `200`.

## Ingestion startup

Before listening, the ingestion process:

1. Applies Drizzle migrations through a dedicated connection.
2. Idempotently seeds the optional load-generator API key.
3. Validates retention configuration.
4. Ensures today's partition.
5. Starts partition, retention, and rollup schedules.
6. Mounts ingestion and health routes.

## Query startup

The query process mounts static dashboard files, query routes, aggregation routes, and health checking.

## Public readiness

Nginx starts only after both internal processes report that PostgreSQL responds to `SELECT 1`. Public `GET /health` is routed to ingestion and returns `503` when PostgreSQL is unavailable.

The complete sequence is shown in [container architecture](../diagrams/container-architecture.md).
