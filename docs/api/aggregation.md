# Aggregation API

## `GET /logs/aggregate`

Returns time-bucketed counts. Authentication is not required unless enabled; authenticated requests need the `query` scope.

## Parameters

| Parameter    | Required | Meaning                             |
| ------------ | -------- | ----------------------------------- |
| `since`      | Yes      | Inclusive ISO 8601 lower bound      |
| `until`      | Yes      | Exclusive ISO 8601 upper bound      |
| `bucket`     | Yes      | `1m`, `5m`, `1h`, or `1d`           |
| `group_by`   | No       | `service` or `level`                |
| `service`    | No       | Exact service filter                |
| `level`      | No       | Exact level filter                  |
| `attr.<key>` | No       | Attribute equality compared as text |
| `q`          | No       | Case-insensitive message substring  |

```bash
curl 'http://localhost:8080/logs/aggregate?since=2026-07-20T14:00:00Z&until=2026-07-20T15:00:00Z&bucket=1m&group_by=service'
```

## Response

```json
{
  "buckets": [
    {
      "start": "2026-07-20T14:00:00.000Z",
      "group": "checkout",
      "count": 118
    }
  ]
}
```

Buckets are ordered by start time ascending. Empty buckets may be omitted. Without `group_by`, every returned row has `group: null`.

Requests without message or attribute filters use `logs_minutely`. Requests with `q` or `attr.*` aggregate authoritative raw logs.
