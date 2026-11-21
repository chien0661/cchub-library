#!/usr/bin/env bash
# Readable bridge conversation: time, from -> to, thread, text.
# Usage: scripts/bridge-log.sh [-f] [--thread ID] [--last N]     (-f = follow; default last 50)
. "$(dirname "$0")/lib/agent-events.sh"
F=0; TH=""; N=50
while [ $# -gt 0 ]; do case "$1" in -f) F=1 ;; --thread) TH="${2:-}"; shift ;; --last) N="${2:-50}"; shift ;; esac; shift; done
M="$AGENT_BRIDGE_DIR/messages.jsonl"; [ -f "$M" ] || { echo "no messages yet"; exit 0; }
FILTER='fromjson? | select($th == "" or .thread == $th) | "\(.ts[11:19]) \(.from) -> \(.to)\(if .thread then " [" + .thread + "]" else "" end) <\(.type)>\(if .files and (.files|length)>0 then " files=" + (.files|join(",")) else "" end): \(.body | gsub("\n"; " ⏎ "))"'
if [ "$F" = 1 ]; then tail -n "$N" -F "$M" | jq --unbuffered -Rr --arg th "$TH" "$FILTER"
else tail -n 1000 "$M" | jq -Rr --arg th "$TH" "$FILTER" | tail -n "$N"; fi
