# Error responses

Client and authentication errors use JSON with an `error` description unless the ingestion contract requires the accepted/rejected structure.

| Status | Meaning                                                                                  | Typical response                                 |
| ------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `200`  | At least one log persisted, or a valid query completed                                   | Endpoint-specific body                           |
| `400`  | Malformed JSON, invalid request structure, invalid log batch, or invalid query parameter | `{ "error": "..." }` or ingestion rejection body |
| `401`  | Missing, malformed, or unknown API key when authentication is enabled                    | `{ "error": "..." }`                             |
| `403`  | Valid API key lacks the required scope                                                   | `{ "error": "..." }`                             |
| `503`  | Ingestion buffer is full, persistence failed, or health dependency is unavailable        | `{ "error": "..." }` or health body              |
| `500`  | Unexpected internal error                                                                | `{ "error": "Something went wrong on our end" }` |

Backpressure and ingestion persistence failures include `Retry-After: 1`. Clients should retain the original batch and retry safely because these requests were not acknowledged as accepted.

Malformed JSON example:

```json
{
  "error": "Malformed JSON body"
}
```

Health dependency failure example:

```json
{
  "status": "unhealthy",
  "dependencies": {
    "postgres": "down"
  }
}
```
