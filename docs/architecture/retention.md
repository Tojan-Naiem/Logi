# Retention architecture

Retention is implemented through daily partition lifecycle management rather than large row-by-row deletes.

## Scheduling

- Startup ensures today's partition exists.
- At `03:00` each day, the partition scheduler prepares the next 30 days.
- At `03:10`, the retention scheduler applies `LOG_RETENTION_DAYS`, which defaults to 30.

The container timezone is UTC unless explicitly changed, so these schedules operate in UTC in the standard image.

## Cleanup

The retention job discovers child partitions through PostgreSQL catalog tables. A partition is dropped when its exclusive end is at or before the cutoff. It also deletes matching rows from `logs_default` and `logs_minutely`.

Partition drops are metadata-oriented operations and avoid the long locks, dead tuples, and vacuum pressure associated with deleting millions of raw rows.

## Failure behavior

Scheduled job failures are logged and retried at the next scheduled run. A failure does not stop ingestion. Operators can restart the service or invoke the underlying job during maintenance after resolving the database problem.
