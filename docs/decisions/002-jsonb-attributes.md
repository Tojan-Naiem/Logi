# ADR 002: Store log attributes as JSONB

## Status

Accepted.

## Context

Different producers attach different flat metadata keys. Fixed columns would require schema changes for every new attribute, while an unvalidated document model would complicate query semantics.

## Decision

Store attributes in a nullable PostgreSQL JSONB column. Accept only a flat object whose values are strings, numbers, or booleans. Implement `attr.<key>` through parameterized text extraction.

## Alternatives considered

- A fixed relational column set.
- An entity-attribute-value table.
- Unrestricted nested JSON.
- A separate document or search database.

## Consequences

The schema remains flexible and the API has predictable equality semantics. Broad attribute queries can be expensive because the benchmark-oriented schema does not maintain a GIN index. Targeted indexes may be introduced after workload measurement.
