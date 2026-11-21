#!/usr/bin/env bash
# Shared helpers. Source it:  . scripts/lib/agent-events.sh
# agent_event: appends one JSON line to <bridge dir>/events.jsonl (O_APPEND, one write per line -> safe for concurrent writers).
# Contract: {ts, task, agent, phase, event, reason, artifact, session}; event = started|progress|done|failed|blocked
# Usage: agent_event <event> [reason] [artifact]   (task/agent/phase/session from AGENT_TASK / AGENT_NAME / AGENT_PHASE / AGENT_SESSION)
# Env: AGENT_BRIDGE_DIR (default <root>/.agent-bridge), AGENT_EVENTS_FILE (full override)
# load_agent_env: reads ONLY AGENT_MODE, AGENT_EXECUTOR_*, AGENT_STALL_SECONDS from .env (never sourced, never printed); real env wins.
AGENT_EVENTS_ROOT="${AGENT_EVENTS_ROOT:-${CLAUDE_PROJECT_DIR:-$PWD}}"
AGENT_BRIDGE_DIR="${AGENT_BRIDGE_DIR:-$AGENT_EVENTS_ROOT/.agent-bridge}"
AGENT_EVENTS_FILE="${AGENT_EVENTS_FILE:-$AGENT_BRIDGE_DIR/events.jsonl}"
export AGENT_BRIDGE_DIR

load_agent_env() {
  local f="$AGENT_EVENTS_ROOT/.env" k v
  [ -f "$f" ] || return 0
  while IFS='=' read -r k v; do
    k="${k#export }"; k="${k// /}"; v="${v%$'\r'}"; v="${v%%[[:space:]]#*}"; v="${v%"${v##*[![:space:]]}"}"
    v="${v%\"}"; v="${v#\"}"; v="${v%\'}"; v="${v#\'}"
    case "$k" in AGENT_MODE|AGENT_TRANSPORT|AGENT_STALL_SECONDS|AGENT_EXECUTOR_[A-Z_]*) ;; *) continue ;; esac
    [[ "$v" =~ ^[A-Za-z0-9_.-]+$ ]] || continue
    [ -n "${!k+x}" ] || export "$k=$v"
  done < <(grep -E '^(export +)?(AGENT_MODE|AGENT_TRANSPORT|AGENT_STALL_SECONDS|AGENT_EXECUTOR_[A-Z_]+)=' "$f" 2>/dev/null)
  return 0
}

agent_event() {
  mkdir -p "$(dirname "$AGENT_EVENTS_FILE")"
  local ts; ts="$(date -u +%FT%TZ)"
  if command -v jq >/dev/null 2>&1; then
    jq -nc --arg ts "$ts" --arg task "${AGENT_TASK:-}" --arg agent "${AGENT_NAME:-opencode}" --arg phase "${AGENT_PHASE:-}" \
      --arg event "$1" --arg reason "${2:-}" --arg artifact "${3:-${AGENT_ARTIFACT:-}}" --arg session "${AGENT_SESSION:-}" \
      '{ts:$ts,task:$task,agent:$agent,phase:$phase,event:$event,reason:$reason[:500],artifact:$artifact,session:$session}' >>"$AGENT_EVENTS_FILE" \
      || echo "agent_event: failed to write event '$1'" >&2
  else
    node -e 'const [ts,task,agent,phase,event,reason,artifact,session]=process.argv.slice(1);process.stdout.write(JSON.stringify({ts,task,agent,phase,event,reason:reason.slice(0,500),artifact,session})+"\n")' \
      "$ts" "${AGENT_TASK:-}" "${AGENT_NAME:-opencode}" "${AGENT_PHASE:-}" "$1" "${2:-}" "${3:-${AGENT_ARTIFACT:-}}" "${AGENT_SESSION:-}" >>"$AGENT_EVENTS_FILE" \
      || echo "agent_event: failed to write event '$1' (jq missing, node fallback failed)" >&2
  fi
}
