# Retention operations

Set retention with a positive integer number of days:

```env
LOG_RETENTION_DAYS=30
```

Invalid values stop ingestion startup, preventing an accidentally destructive policy.

## Normal schedule

- `03:00` UTC: prepare daily partitions 30 days ahead.
- `03:10` UTC: apply retention.

Retention drops expired `logs_YYYY_MM_DD` partitions, removes expired fallback rows from `logs_default`, and removes expired derived rows from `logs_minutely`.

## Inspect partitions

```bash
docker compose exec postgres \
  psql -U postgres -d Logi -c \
  "SELECT child.relname FROM pg_inherits JOIN pg_class parent ON inhparent = parent.oid JOIN pg_class child ON inhrelid = child.oid WHERE parent.relname = 'logs' ORDER BY child.relname;"
```

## Recovery

If a retention run fails, inspect application and PostgreSQL logs, fix the dependency or permission problem, and restart the application or wait for the next schedule. Do not manually drop an unresolved broad table name; identify exact daily partitions first.
