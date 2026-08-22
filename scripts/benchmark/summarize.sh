#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/common.sh"

if ! command -v jq >/dev/null 2>&1; then
  echo "jq is required to summarize benchmark reports." >&2
  exit 1
fi

if (( $# > 0 )); then
  reports=("$@")
else
  shopt -s nullglob
  reports=("$RESULTS_DIR"/*.json)
fi

if (( ${#reports[@]} == 0 )); then
  echo "No benchmark reports found in $RESULTS_DIR" >&2
  exit 1
fi

printf "%-36s %10s %10s %10s %10s %8s\n" \
  "REPORT" "LOAD/S" "LOAD P95" "STRESS/S" "STRESS P95" "SCORE"

for report in "${reports[@]}"; do
  jq -r --arg report "$(basename -- "$report")" '
    def scenario($name):
      (.scenarios[] | select(.scenario == $name)) // {};
    (scenario("load")) as $load |
    (scenario("stress")) as $stress |
    [
      $report,
      ($load.logsPerSecond // 0 | floor),
      ($load.latencyP95Ms // 0 | floor),
      ($stress.logsPerSecond // 0 | floor),
      ($stress.latencyP95Ms // 0 | floor),
      (.score.score // 0 | . * 10 | round / 10)
    ] | @tsv
  ' "$report" | while IFS=$'\t' read -r name load load_p95 stress stress_p95 score; do
    printf "%-36s %10s %10s %10s %10s %8s\n" \
      "$name" "$load" "${load_p95}ms" "$stress" "${stress_p95}ms" "$score"
  done
done
