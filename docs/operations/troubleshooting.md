# Troubleshooting

## `/health` never becomes ready

Inspect the stack:

```bash
docker compose ps
docker compose logs app postgres
```

Common causes are an occupied host port, an invalid `DB_URL`, failed migrations, invalid retention configuration, or insufficient startup resources.

## Port already allocated

Find the existing container or host process using `8080` or `5432`, stop it, or set a different `APP_PORT`. PostgreSQL's host mapping is currently fixed at `5432`, although container-to-container traffic still uses the `postgres` hostname.

## `getaddrinfo EAI_AGAIN postgres`

The application cannot resolve the Compose database hostname. Run the service through the same Compose project and network, confirm the service is named `postgres`, and inspect `docker compose ps`. Do not use `postgres` as a host name from a process running directly on the host.

## API returns `401`

Check `AUTH_ENABLED`. If it is `true`, send the seeded key:

```bash
curl -H "Authorization: Bearer $LOADGEN_API_KEY" http://localhost:8080/logs
```

For benchmark compatibility, run with `AUTH_ENABLED=false` unless the benchmark has been given the configured key.

## API returns `503`

The ingestion buffer may be full or PostgreSQL persistence may have failed. Respect `Retry-After`, inspect logs, and check database health. Raising the pending-row limit consumes more application memory and does not increase PostgreSQL capacity.

## Benchmark misses scheduled iterations

The generator may be constrained rather than the service. Compare runs on the same machine, close CPU-heavy applications, and avoid allocating the generator so many CPUs that it contends with the application and PostgreSQL. Quote the reported machine speed and Docker capacity with every score.

## Aggregation differs briefly from raw queries

Minutely rollups flush asynchronously after raw persistence. Retry after the freshness window. Persistent differences after a crash may indicate the known absence of durable rollup reconciliation.
