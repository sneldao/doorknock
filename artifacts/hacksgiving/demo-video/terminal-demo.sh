#!/usr/bin/env bash
set -e
export PS1='$ '
clear
typeout() {
  local s="$1"
  printf '$ '
  for ((i=0; i<${#s}; i++)); do printf '%s' "${s:i:1}"; sleep 0.010; done
  printf '\n'
  sleep 0.25
}
run() {
  typeout "$1"
  eval "$1"
  sleep 0.7
  echo
}
run "sprite exec -s doorknock -- sh -lc 'curl -s http://localhost:3000/api/connectors | jq -c \"{tavily:.connectors.tavily.probe.status,tavilyKeyOnSprite:.connectors.tavily.credentialOnSprite,model:.connectors.model.probe.status,modelKeyOnSprite:.connectors.model.credentialOnSprite}\"'"
run "sprite exec -s doorknock -- ls -lh /app/briefs/2026-11-30/01-anthropic"
run "sprite exec -s doorknock -- sh -lc 'jq -r .gate.verdictLine /app/briefs/2026-11-30/01-anthropic/result.json'"
run "sprite exec -s doorknock -- sed -n '1,18p' /app/briefs/2026-11-30/01-anthropic/digest.md"
run "sprite exec -s doorknock -- sh -lc 'jq -c .artifactHashes /app/briefs/2026-11-30/01-anthropic/metadata.json'"
typeout "checkpoint v5 — reproducible Sprite state"
printf 'checkpoint v5 — reproducible Sprite state\n'
sleep 1.8
