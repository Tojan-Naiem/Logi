# API authentication

Authentication defaults to disabled. With `AUTH_ENABLED=false`, all required endpoints behave as the unauthenticated core API and unknown authorization headers are ignored.

Enable it and seed a full-access key:

```bash
AUTH_ENABLED=true \
LOADGEN_API_KEY='replace-with-a-random-secret' \
docker compose up --build
```

Send credentials through the standard header:

```http
Authorization: Bearer replace-with-a-random-secret
```

Credentials are never accepted through the query string or request body.

## Scope mapping

| Endpoint              | Required scope      |
| --------------------- | ------------------- |
| `GET /health`         | None; always public |
| `POST /logs`          | `ingest`            |
| `GET /logs`           | `query`             |
| `GET /logs/aggregate` | `query`             |

Missing, malformed, and unknown credentials return `401`. A known key without the required scope returns `403`.

The seeded key is upserted before readiness and survives restarts because only its hash and scopes are stored in PostgreSQL.
