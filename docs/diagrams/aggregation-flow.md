# Aggregation flow

```mermaid
flowchart TD
    C[GET /logs/aggregate] --> N[Nginx]
    N --> Q[Query process :8082]
    Q --> A[Optional query-scope authentication]
    A --> V[Validate since, until, bucket, group_by and filters]
    V --> D{Contains q or attr.*?}
    D -->|No| R[(logs_minutely)]
    D -->|Yes| L[(Partitioned raw logs)]
    R --> BIN[date_bin into 1m, 5m, 1h or 1d]
    L --> BIN
    BIN --> GROUP[Optional service or level grouping]
    GROUP --> ORDER[Order bucket start ascending]
    ORDER --> RESP[Return buckets; group null when ungrouped]
```
