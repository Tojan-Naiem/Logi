# Container architecture

```mermaid
flowchart TB
    C[Clients and load generator] --> N
    B[Browser] --> N

    subgraph APP[Application container]
        PM[Process manager]
        N[Nginx :8080]
        I[Ingestion Node.js process :8081]
        Q[Query Node.js process :8082]
        PM --> I
        PM --> Q
        PM --> N
        N -->|POST /logs and health| I
        N -->|GET /logs, aggregate and dashboard| Q
    end

    subgraph DB[PostgreSQL container]
        P[(PostgreSQL :5432)]
        V[(postgres_data volume)]
        P --> V
    end

    I -->|COPY, rollups, auth, jobs| P
    Q -->|Raw queries, aggregation, auth| P
```

Nginx provides endpoint routing and event-loop isolation. It does not load-balance multiple replicas.

## Startup sequence

```mermaid
sequenceDiagram
    participant D as Docker Compose
    participant P as PostgreSQL
    participant M as Process manager
    participant I as Ingestion
    participant Q as Query
    participant N as Nginx

    D->>P: Start and wait for pg_isready
    D->>M: Start application container
    M->>I: Spawn on 8081
    M->>Q: Spawn on 8082
    I->>P: Migrate, seed key, ensure partition
    I->>I: Start lifecycle jobs and rollup flusher
    I-->>M: /health 200
    Q-->>M: /health 200
    M->>N: Start public proxy on 8080
```
