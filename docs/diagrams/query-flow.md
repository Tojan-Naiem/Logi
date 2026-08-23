# Raw-log query flow

```mermaid
flowchart TD
    C[GET /logs] --> N[Nginx]
    N --> Q[Query process :8082]
    Q --> A[Optional query-scope authentication]
    A --> V[Validate filters, range, limit and cursor]
    V --> ATTR[Parse attr.* filters]
    ATTR --> CUR[Decode opaque cursor]
    CUR --> SQL[Build parameterized SQL conditions]
    SQL --> RAW[(Partitioned logs and logs_default)]
    RAW --> ORD[ORDER BY timestamp DESC, id DESC]
    ORD --> LIM[Fetch limit + 1]
    LIM --> MORE{Additional row?}
    MORE -->|Yes| ENC[Encode final returned row as next_cursor]
    MORE -->|No| NULL[next_cursor = null]
    ENC --> RESP[Return logs and cursor]
    NULL --> RESP
```

All provided service, level, time, attribute, message, and cursor conditions are combined. The raw table is authoritative.
