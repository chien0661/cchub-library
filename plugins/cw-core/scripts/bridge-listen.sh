#!/usr/bin/env bash
# Per-session feed for Claude `Monitor` (persistent): one line per NEW bridge message addressed to this session,
# plus failed/blocked events (incl. "thread limit"). Does not mark anything read: call read_inbox after a notification.
# Usage: scripts/bridge-listen.sh [peer-name]     (name = my identity from list_peers: claude, claude-2 ...; default $AGENT_NAME or claude)
# Env: AGENT_BRIDGE_DIR
. "$(dirname "$0")/lib/agent-events.sh"
ME="$(echo "${1:-${AGENT_NAME:-claude}}" | tr 'A-Z' 'a-z')"; D="$AGENT_BRIDGE_DIR"
mkdir -p "$D"; touch "$D/messages.jsonl" "$D/events.jsonl"
trap 'kill $(jobs -p) 2>/dev/null' EXIT
trap 'exit 143' TERM
trap 'exit 130' INT
tail -n0 -F "$D/messages.jsonl" 2>/dev/null | jq --unbuffered -Rr --arg me "$ME" '
  fromjson? | select(.to == $me or ((.to == "*" or .to == "all") and .from != $me))
  | "[bridge] \(.from) -> \(.to)\(if .thread then " thread=" + .thread else "" end) <\(.type)>: \(.body | gsub("\\s+"; " ") | .[0:200]) (call read_inbox)"' &
tail -n0 -F "$D/events.jsonl" 2>/dev/null | jq --unbuffered -Rr '
  fromjson? | select(.event == "failed" or .event == "blocked") | "[event] \(.event) \(.task // "-") \(.phase // ""): \(.reason)"' &
wait
