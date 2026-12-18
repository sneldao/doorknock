#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
PYTHON_BIN="${PYTHON_BIN:-../.venv-fetch/bin/python}"
mkdir -p runlogs

start_one() {
  local name="$1"
  local script="$2"
  local pid_file="runlogs/${name}.pid"
  if [[ -s "$pid_file" ]] && ps -p "$(cat "$pid_file")" >/dev/null 2>&1; then
    echo "$name already running as pid $(cat "$pid_file")"
    return
  fi
  "$PYTHON_BIN" "$script" > "runlogs/${name}.log" 2>&1 &
  echo $! > "$pid_file"
  echo "$name started as pid $(cat "$pid_file")"
}

start_one coordinator_agent coordinator_agent.py
start_one intake_agent intake_agent.py
start_one trust_agent trust_agent.py
