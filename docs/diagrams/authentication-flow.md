# Authentication flow

```mermaid
flowchart TD
    R[Data endpoint request] --> E{AUTH_ENABLED?}
    E -->|No| CONT[Continue without authentication]
    E -->|Yes| H{Valid Bearer header?}
    H -->|No| U1[401]
    H -->|Yes| HASH[SHA-256 hash plaintext key]
    HASH --> C{Process-local cache hit?}
    C -->|Yes| S[Read cached scopes]
    C -->|No| P{Same hash lookup pending?}
    P -->|Yes| SHARE[Share pending Promise]
    P -->|No| DB[(Query api_keys by hash)]
    DB --> FOUND{Key exists?}
    FOUND -->|No| U2[401]
    FOUND -->|Yes| CACHE[Cache scopes with TTL/LRU bound]
    CACHE --> S
    SHARE --> S
    S --> AUTH{Required scope exists?}
    AUTH -->|No| F[403]
    AUTH -->|Yes| CONT
```

`GET /health` bypasses this flow and is always public.
