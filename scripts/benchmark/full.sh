#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/common.sh"

OUTPUT_FILE="${OUTPUT_FILE:-$RESULTS_DIR/full-$(timestamp).json}"

echo "Running full benchmark"
echo "Report: $OUTPUT_FILE"

run_benchmark --full --json "$OUTPUT_FILE"
