# Query API

## `GET /logs`

Returns raw log records. Authentication is not required unless enabled; authenticated requests need the `query` scope.

## Parameters

| Parameter    | Required | Meaning                                   |
| ------------ | -------- | ----------------------------------------- |
| `service`    | No       | Exact service match                       |
| `level`      | No       | Exact supported level                     |
| `since`      | No       | Inclusive ISO 8601 lower bound            |
| `until`      | No       | Exclusive ISO 8601 upper bound            |
| `attr.<key>` | No       | JSONB attribute equality compared as text |
| `q`          | No       | Case-insensitive message substring        |
| `limit`      | No       | Default 100; range 1–1000                 |
| `cursor`     | No       | Opaque cursor from the previous response  |

All filters may be combined. `until` must be later than `since`.

```bash
curl 'http://localhost:8080/logs?service=checkout&level=error&attr.region=eu-west&limit=100'
```

## Response

```json
{
  "logs": [
    {
      "id": 42,
      "timestamp": "2026-07-20T14:32:01.123Z",
      "level": "error",
      "service": "checkout",
      "message": "payment declined",
      "attributes": { "region": "eu-west" }
    }
  ],
  "next_cursor": null
}
```

Rows are sorted by timestamp descending and ID descending. When another page exists, `next_cursor` is an opaque encoded representation of the final returned row's timestamp and ID. Clients must not construct or modify it.

Invalid parameters return HTTP `400` with an `error` string. An empty valid query returns an empty `logs` array and `next_cursor: null`.
