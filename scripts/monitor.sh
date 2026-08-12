#!/usr/bin/env bash

set -u

INTERVAL=2
OUTPUT_DIR="tests/results"
CSV_FILE="$OUTPUT_DIR/container-metrics-$(date +%Y%m%d-%H%M%S).csv"

mkdir -p "$OUTPUT_DIR"

echo "Monitoring Docker containers every ${INTERVAL}s"
echo "CSV: $CSV_FILE"
echo "Press Ctrl+C to stop and print summary."
echo

echo "timestamp,container,cpu_percent,memory_usage,memory_percent" > "$CSV_FILE"

cleanup() {
    echo
    echo "========================================"
    echo "MONITORING SUMMARY"
    echo "========================================"

    awk -F',' '
    NR > 1 {
        container=$2

        gsub("%", "", $3)
        cpu=$3+0

        mem_percent=$5
        gsub("%", "", mem_percent)
        mem_percent=mem_percent+0

        if (!(container in max_cpu) || cpu > max_cpu[container]) {
            max_cpu[container]=cpu
            max_cpu_time[container]=$1
        }

        if (!(container in max_mem_percent) || mem_percent > max_mem_percent[container]) {
            max_mem_percent[container]=mem_percent
            max_mem_time[container]=$1
            max_mem_usage[container]=$4
        }
    }

    END {
        printf "\n%-35s %-12s %-22s %-12s %-22s\n",
            "CONTAINER",
            "MAX CPU",
            "CPU TIME",
            "MAX RAM %",
            "RAM TIME"

        printf "%-35s %-12s %-22s %-12s %-22s\n",
            "-----------------------------------",
            "------------",
            "----------------------",
            "------------",
            "----------------------"

        for (container in max_cpu) {
            printf "%-35s %-12.2f %-22s %-12.2f %-22s\n",
                container,
                max_cpu[container],
                max_cpu_time[container],
                max_mem_percent[container],
                max_mem_time[container]
        }
    }
    ' "$CSV_FILE"

    echo
    echo "Full metrics saved to:"
    echo "$CSV_FILE"
    echo
     exit 0
}

trap cleanup INT TERM

while true; do
    timestamp=$(date '+%Y-%m-%d %H:%M:%S')

    docker stats \
        --no-stream \
        --format "{{.Name}},{{.CPUPerc}},{{.MemUsage}},{{.MemPerc}}" |
    while IFS=',' read -r container cpu memory mem_percent; do
        echo "$timestamp,$container,$cpu,$memory,$mem_percent" >> "$CSV_FILE"
    done

    sleep "$INTERVAL"
done