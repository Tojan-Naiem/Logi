# Database schema

```mermaid
erDiagram
    LOGS {
        timestamptz timestamp PK
        bigint id PK
        level level
        text service
        text message
        jsonb attributes
    }

    LOGS_MINUTELY {
        timestamptz bucket_start PK
        text service PK
        level level PK
        bigint count
    }

    API_KEYS {
        bigint id PK
        text name UK
        text key_hash UK
        text_array scopes
        timestamptz created_at
    }
```

`LOGS` is a range-partitioned parent with daily children and a `logs_default` fallback. `LOGS_MINUTELY` is derived from raw logs; there is no foreign-key relationship because rollup rows represent groups rather than individual records.
