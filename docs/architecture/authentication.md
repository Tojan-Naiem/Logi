# Authentication architecture

Authentication is an additive optional feature controlled by `AUTH_ENABLED`, which defaults to `false`. `/health` is always public.

When enabled, the three data routes require `Authorization: Bearer <key>`. Ingestion requires the `ingest` scope; querying and aggregation require `query`.

## Credential flow

1. Parse the Bearer header.
2. Hash the plaintext key with SHA-256.
3. Check the process-local TTL/LRU cache using the hash.
4. On a miss, query `api_keys` by its unique hash.
5. Coalesce concurrent misses for the same hash into one database query.
6. Verify the required scope.

See the [authentication flow diagram](../diagrams/authentication-flow.md).

## Per-process caches

The ingestion and query processes do not share memory, so each maintains its own bounded cache. PostgreSQL remains authoritative. Invalid keys are not cached, and cached permissions may remain valid until `AUTH_CACHE_TTL_SECONDS` expires.

## Startup seeding

When authentication and `LOADGEN_API_KEY` are both configured, the ingestion process idempotently upserts a `load-generator` key with `ingest` and `query` scopes before becoming ready. Only the SHA-256 hash is stored.

When authentication is enabled without a seed key, the service still starts and remains healthy but has no automatically usable credential.
