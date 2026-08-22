#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/common.sh"

DURATION_SCALE="${DURATION_SCALE:-0.25}"
DATASET_SIZE="${DATASET_SIZE:-250000}"
SCENARIOS="${SCENARIOS:-load,stress}"
OUTPUT_FILE="${OUTPUT_FILE:-$RESULTS_DIR/quick-$(timestamp).json}"

echo "Running quick benchmark"
echo "Scenarios: $SCENARIOS"
echo "Duration scale: $DURATION_SCALE"
echo "Dataset size: $DATASET_SIZE"
echo "Report: $OUTPUT_FILE"

run_benchmark \
  --duration-scale "$DURATION_SCALE" \
  --dataset-size "$DATASET_SIZE" \
  --scenarios "$SCENARIOS" \
  --json "$OUTPUT_FILE"
