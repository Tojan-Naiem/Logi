# Ingestion API

## `POST /logs`

Accepts one JSON batch. Authentication is not required unless `AUTH_ENABLED=true`, in which case the key needs the `ingest` scope.

```json
{
  "logs": [
    {
      "timestamp": "2026-07-20T14:32:01.123Z",
      "level": "error",
      "service": "checkout",
      "message": "payment declined",
      "attributes": {
        "user_id": "42",
        "region": "eu-west",
        "retries": 3
      }
    }
  ]
}
```

## Validation

| Field        | Rule                                                              |
| ------------ | ----------------------------------------------------------------- |
| `timestamp`  | Required ISO 8601 string; no more than five minutes in the future |
| `level`      | `debug`, `info`, `warn`, or `error`                               |
| `service`    | Required non-empty string                                         |
| `message`    | Required non-empty string                                         |
| `attributes` | Optional flat object; values are strings, numbers, or booleans    |

Entries are validated independently. Unknown extra fields are not persisted.

## Successful or partially successful response

HTTP `200` is returned when at least one entry is durably persisted:

```json
{
  "accepted": 1,
  "rejected": [
    {
      "index": 1,
      "reason": "level must be one of: debug, info, warn, error"
    }
  ]
}
```

## Rejected batch

HTTP `400` is returned when the top-level structure is invalid, JSON is malformed, or every entry is invalid. An entirely invalid entry batch includes `accepted: 0` and the rejection list.

## Backpressure and persistence failure

HTTP `503` includes `Retry-After: 1` when the bounded buffer cannot accept more rows or persistence fails. Clients should retry with backoff and must not treat the failed request as accepted.

```bash
curl -X POST http://localhost:8080/logs \
  -H 'Content-Type: application/json' \
  -d '{"logs":[{"timestamp":"2026-07-20T14:32:01Z","level":"info","service":"api","message":"ready"}]}'
```
