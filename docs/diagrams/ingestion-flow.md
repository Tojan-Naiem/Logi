# Ingestion flow

```mermaid
sequenceDiagram
    participant C as Client
    participant N as Nginx
    participant A as Auth middleware
    participant V as Validation/controller
    participant B as Bounded buffer
    participant P as PostgreSQL
    participant R as Rollup buffer

    C->>N: POST /logs
    N->>A: Route to ingestion :8081
    alt AUTH_ENABLED=true
        A->>A: Hash key and verify ingest scope
    end
    A->>V: Continue
    V->>V: Validate each entry
    alt no valid entries
        V-->>C: 400 accepted=0, rejected[]
    else buffer capacity exceeded
        V->>B: Add accepted entries
        B-->>C: 503 + Retry-After
    else valid work accepted
        V->>B: Add complete request
        B->>B: Group bounded requests
        B->>P: Binary COPY raw logs
        alt COPY succeeds
            P-->>B: Persisted
            B->>R: Add minutely counts
            B-->>V: Resolve request
            V-->>C: 200 accepted + rejected[]
        else COPY fails
            P-->>B: Error
            B-->>V: Reject included requests
            V-->>C: 503 + Retry-After
        end
    end
```
