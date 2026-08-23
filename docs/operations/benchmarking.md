# Benchmarking

Logi includes reproducible wrappers around `@foothill/logs-benchmark`.

## Commands

```bash
npm run benchmark:quick
npm run benchmark:flush
npm run benchmark:full
npm run benchmark:summary
```

- `quick` uses a shortened load/stress run and a smaller dataset.
- `flush` compares configured flush intervals sequentially.
- `full` runs the platform-equivalent scenario and one-million-row seed.
- `summary` compares JSON reports using `jq`.

Reports are written to the ignored `benchmark-results/` directory.

## Recommended full run

```bash
AUTH_ENABLED=false \
LOADGEN_API_KEY= \
LOG_FLUSH_INTERVAL_MS=50 \
GENERATOR_CPUS=4 \
npm run benchmark:full
```

Useful overrides include `BENCHMARK_SEED`, `GENERATOR_CPUS`, `DURATION_SCALE`, `DATASET_SIZE`, `SCENARIOS`, `FLUSH_INTERVALS`, `RESULTS_DIR`, and `OUTPUT_FILE`.

## Resource monitoring

Run this in another terminal while a manually controlled stack or test is active:

```bash
scripts/monitor.sh
```

It samples Docker CPU and memory usage into `tests/results/` and prints peak values when interrupted.

## Recorded reference result

The documented full run achieved 94.7/100 with 15/15 correctness, 14,999.17 logs/s load throughput, zero load errors, 90.81 ms ingestion p95, 16 ms aggregate p95, and 4/4 consistency and reliability scenarios. Docker reported 8 CPUs and 15 GiB; the application and PostgreSQL remained under the platform-imposed container limits.

Performance scores vary with host core speed and generator scheduling. Compare code changes through repeated runs on the same machine and configuration; do not treat one local score as a guaranteed platform grade.
