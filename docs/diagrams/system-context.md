# System context

```mermaid
flowchart LR
    Producers[Applications and load generator] -->|Structured log batches| Logi[Logi service]
    Users[Operators and dashboard users] -->|Queries and aggregations| Logi
    Logi -->|Authoritative reads and writes| PostgreSQL[(PostgreSQL)]
    Logi -->|JSON API responses| Producers
    Logi -->|Logs, cursors and buckets| Users
```

Logi owns validation, ingestion batching, querying, aggregation, retention, and optional API-key authorization. PostgreSQL is the only persistent system of record.
