# Deployment

## Local Compose deployment

Requirements are Docker, Docker Compose, and free host ports `8080` and `5432`.

```bash
docker compose up --build
```

Wait for readiness:

```bash
curl --fail http://localhost:8080/health
```

Stop while preserving data:

```bash
docker compose down
```

Stop and remove the PostgreSQL volume:

```bash
docker compose down --volumes
```

The last command permanently removes local Logi data.

## Runtime topology

The application image contains Node.js and Nginx. Its process manager starts ingestion on `8081`, query on `8082`, waits for both, and then exposes Nginx on container port `8080`.

PostgreSQL data is mounted on `postgres_data`. Compose waits for PostgreSQL health before starting the application service.

## Resource profile

The checked-in Compose file declares the evaluation limits:

- Application: `0.5 CPU`, `256 MB`
- PostgreSQL: `1 CPU`, `1 GB`

The benchmark CLI applies its own platform override and ignores local resource-limit modifications.

## Production considerations

The current topology is designed for the project contract, not a distributed deployment. Production hardening would require external TLS, secret management, backups, graceful shutdown, scheduler leader election, durable rollup reconciliation, and a deliberate horizontal-scaling strategy.
