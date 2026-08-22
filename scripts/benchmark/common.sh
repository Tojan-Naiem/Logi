#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd -- "$SCRIPT_DIR/../.." && pwd)"
RESULTS_DIR="${RESULTS_DIR:-$PROJECT_ROOT/benchmark-results}"
BENCHMARK_PACKAGE="${BENCHMARK_PACKAGE:-github:Ahmad-Abbas-Foothill/logs-benchmark-cli}"
COMPOSE_FILE="${COMPOSE_FILE:-$PROJECT_ROOT/docker-compose.yml}"
BENCHMARK_SEED="${BENCHMARK_SEED:-6122026}"
GENERATOR_CPUS="${GENERATOR_CPUS:-4}"

mkdir -p "$RESULTS_DIR"

timestamp() {
  date -u +%Y%m%dT%H%M%SZ
}

run_benchmark() {
  AUTH_ENABLED="${AUTH_ENABLED:-false}" \
  LOADGEN_API_KEY="${LOADGEN_API_KEY:-}" \
  npx --yes "$BENCHMARK_PACKAGE" \
    --compose "$COMPOSE_FILE" \
    --seed "$BENCHMARK_SEED" \
    --generator-cpus "$GENERATOR_CPUS" \
    "$@"
}
