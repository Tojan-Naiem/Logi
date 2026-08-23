# ADR 007: Cache successful API-key lookups per process

## Status

Accepted.

## Context

When optional authentication is enabled, querying PostgreSQL for the same valid key on every request adds avoidable latency and database work. The two application roles do not share memory.

## Decision

Use a bounded TTL/LRU cache keyed by SHA-256 hash in each process. Cache only successful lookups, validate cache settings at startup, coalesce concurrent misses for one hash, and allow caching to be disabled.

## Alternatives considered

- Query PostgreSQL for every request.
- Redis as a shared cache.
- An unbounded in-memory map.
- Cache invalid credentials.

## Consequences

Repeated valid-key authentication avoids PostgreSQL, and memory remains bounded. Revoked permissions may remain usable until TTL expiration, caches are duplicated between roles, and invalid-key attacks still reach PostgreSQL. Redis was not justified for the current scale and resource budget.
