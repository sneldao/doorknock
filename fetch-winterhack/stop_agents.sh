#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
for pid_file in runlogs/*_agent.pid; do
  [[ -e "$pid_file" ]] || continue
  pid="$(cat "$pid_file")"
  if ps -p "$pid" >/dev/null 2>&1; then
    kill "$pid" || true
    echo "stopped $(basename "$pid_file" .pid) pid $pid"
  fi
done
