# Contributing

## Development setup

Use Node.js 22 and Docker. Install exact dependencies with:

```bash
npm ci
```

Start the complete service with:

```bash
docker compose up --build
```

## Before opening a pull request

Run:

```bash
npm run format:check
npm run lint
npm test
docker compose config --quiet
```

For endpoint or infrastructure changes, start the stack and run:

```bash
npm run test:smoke
```

Authentication changes must preserve both CI modes: anonymous access with `AUTH_ENABLED=false`, and seeded Bearer access with `AUTH_ENABLED=true`.

## Design expectations

- Preserve the required endpoint paths and response shapes.
- Keep optional restrictions disabled by default.
- Do not return success before accepted logs are durably persisted.
- Use parameterized SQL for user-controlled values.
- Keep HTTP concerns in controllers and persistence in `db/queries`.
- Add regression tests for correctness and benchmark evidence for performance claims.
- Document new environment variables, operational behavior, and trade-offs.

## Documentation

Update the relevant architecture, API, operations, diagram, or ADR document rather than duplicating large sections. Mermaid diagrams must render on GitHub. Never add real credentials, generated benchmark reports, or temporary logs to documentation.

## Commit and pull-request style

Use a focused conventional subject followed by multiline paragraphs describing behavior, reasoning, and validation. Complete `.github/templates/pull_request_template.md` and call out migrations, configuration, breaking behavior, and untested areas.
