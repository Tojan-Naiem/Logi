# Storage architecture

PostgreSQL is the authoritative persistent store for raw logs, rollups, and API-key metadata. Data is kept on the `postgres_data` Docker volume.

## Raw logs

The `logs` parent table is range-partitioned by event timestamp. Its migration-defined primary key is `(timestamp, id)`, supporting partitioning and deterministic cursor pagination.

Attributes use JSONB because keys vary between producers. The API limits them to flat string, number, and boolean values.

## Partitions

Daily child tables such as `logs_2026_08_23` contain the normal write path. `logs_default` catches timestamps for which a daily partition does not exist, preventing avoidable ingestion failures.

## Minutely rollups

`logs_minutely` uses `(bucket_start, service, level)` as its primary key. It is a derived acceleration structure; raw logs remain authoritative.

## API keys

`api_keys` stores a unique name, unique SHA-256 hash, scopes, and creation time. Plaintext credentials are never persisted.

## Index strategy

The primary keys and unique API-key constraints are retained. Broad raw secondary indexes were removed after benchmarks showed that their write amplification reduced ingestion throughput under the imposed resource limits. Deployments with different query priorities should measure targeted expression, trigram, or JSONB indexes before enabling them.

See the [database schema diagram](../diagrams/database-schema.md).
