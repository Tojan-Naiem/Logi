# Logi documentation

This documentation describes the behavior implemented by the current Logi codebase. Start with the [architecture overview](architecture/overview.md), then use the focused guides below.

## Architecture

- [System overview](architecture/overview.md)
- [Ingestion](architecture/ingestion.md)
- [Raw-log querying](architecture/querying.md)
- [Aggregation](architecture/aggregation.md)
- [Authentication](architecture/authentication.md)
- [Storage](architecture/storage.md)
- [Retention](architecture/retention.md)
- [Startup and readiness](architecture/startup-and-readiness.md)

## Diagrams

- [System context](diagrams/system-context.md)
- [Container architecture](diagrams/container-architecture.md)
- [Ingestion flow](diagrams/ingestion-flow.md)
- [Query flow](diagrams/query-flow.md)
- [Aggregation flow](diagrams/aggregation-flow.md)
- [Authentication flow](diagrams/authentication-flow.md)
- [Database schema](diagrams/database-schema.md)

## API reference

- [Ingestion API](api/ingestion.md)
- [Query API](api/querying.md)
- [Aggregation API](api/aggregation.md)
- [Authentication](api/authentication.md)
- [Errors](api/errors.md)

## Operations

- [Configuration](operations/configuration.md)
- [Deployment](operations/deployment.md)
- [Retention](operations/retention.md)
- [Troubleshooting](operations/troubleshooting.md)
- [Benchmarking](operations/benchmarking.md)

## Design records

- [ADR 001: PostgreSQL as source of truth](decisions/001-postgresql-as-source-of-truth.md)
- [ADR 002: JSONB attributes](decisions/002-jsonb-attributes.md)
- [ADR 003: Daily partitioning](decisions/003-daily-partitioning.md)
- [ADR 004: Binary COPY ingestion](decisions/004-binary-copy-ingestion.md)
- [ADR 005: Minutely rollups](decisions/005-minutely-rollups.md)
- [ADR 006: Nginx process isolation](decisions/006-nginx-process-isolation.md)
- [ADR 007: API-key cache](decisions/007-api-key-cache.md)

See [Contributing](contributing.md) before proposing code or documentation changes.
