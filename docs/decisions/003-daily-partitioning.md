# ADR 003: Partition raw logs by day

## Status

Accepted.

## Context

The service retains approximately one month of time-series data and must remove expired rows without disruptive mass deletes or excessive bloat.

## Decision

Range-partition `logs` by timestamp into daily tables. Prepare partitions ahead of time, retain a default fallback partition, and enforce retention by dropping expired daily partitions.

## Alternatives considered

- One unpartitioned table with scheduled `DELETE`.
- Monthly partitions.
- Application-managed tables without a partitioned parent.

## Consequences

Time-bounded queries can prune partitions and retention is efficient. The application must manage partition creation, and fallback rows require separate cleanup. The composite primary key includes the timestamp partition key.
