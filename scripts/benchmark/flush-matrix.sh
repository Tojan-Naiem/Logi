#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/common.sh"

DURATION_SCALE="${DURATION_SCALE:-0.25}"
DATASET_SIZE="${DATASET_SIZE:-250000}"
SCENARIOS="${SCENARIOS:-load,stress}"
FLUSH_INTERVALS="${FLUSH_INTERVALS:-10 30 50}"
RUN_ID="$(timestamp)"
REPORTS=()

for interval in $FLUSH_INTERVALS; do
  output="$RESULTS_DIR/flush-${interval}ms-$RUN_ID.json"
  REPORTS+=("$output")

  echo "Running flush interval ${interval}ms"
  LOG_FLUSH_INTERVAL_MS="$interval" run_benchmark \
    --duration-scale "$DURATION_SCALE" \
    --dataset-size "$DATASET_SIZE" \
    --scenarios "$SCENARIOS" \
    --json "$output"
done

"$SCRIPT_DIR/summarize.sh" "${REPORTS[@]}"
