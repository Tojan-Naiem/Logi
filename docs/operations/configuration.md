# Configuration

No `.env` file is required. Docker Compose supplies defaults suitable for the required API contract.

| Variable                 | Default             | Purpose                                                   |
| ------------------------ | ------------------- | --------------------------------------------------------- |
| `APP_PORT`               | `8080`              | Public host port                                          |
| `DB_HOST`                | `postgres`          | Compose database hostname                                 |
| `DB_PORT`                | `5432`              | PostgreSQL port                                           |
| `DB_USER`                | `postgres`          | Database user                                             |
| `DB_PASSWORD`            | `postgres`          | Local Compose database password                           |
| `DB_NAME`                | `Logi`              | Database name                                             |
| `DB_URL`                 | Compose-derived URL | Application connection URL                                |
| `LOG_RETENTION_DAYS`     | `30`                | Positive retention period                                 |
| `LOG_BATCH_MAX_SIZE`     | `6000`              | Normal request-aware COPY boundary                        |
| `LOG_FLUSH_INTERVAL_MS`  | `50`                | Maximum batching delay                                    |
| `LOG_MAX_PENDING_ROWS`   | `200000`            | Queued and in-flight row limit                            |
| `LOG_SUCCESS_REQUESTS`   | `false`             | Enable successful-request logs when middleware is mounted |
| `AUTH_ENABLED`           | `false`             | Master authentication switch                              |
| `LOADGEN_API_KEY`        | unset               | Seeded key with ingest and query scopes                   |
| `AUTH_CACHE_ENABLED`     | `true`              | Cache successful key lookups                              |
| `AUTH_CACHE_TTL_SECONDS` | `60`                | Successful-key cache lifetime                             |
| `AUTH_CACHE_MAX_ENTRIES` | `1000`              | Per-process cache bound                                   |

Copy the example when customization is needed:

```bash
cp .env.example .env
docker compose up --build
```

Do not commit real credentials. Production deployments should replace the Compose database password and provide secrets through their deployment platform.
