#!/usr/bin/env bash
# Run one prompt on the background opencode server (starts it if needed), with timeout + events.
# Usage: scripts/opencode-run.sh <role> "<prompt>" [session-title]
# Env (all optional): AGENT_TASK=TASK-003  AGENT_PHASE=implementation|test|...  AGENT_ARTIFACT=<file that must exist after success>
#   OPENCODE_RUN_TIMEOUT=seconds (default 1800)  OPENCODE_PORT (override server port)
# Events written to .agent-bridge/events.jsonl: started, then done | failed (exit code, timeout, missing artifact, server down).
# Exit codes: 0 ok, 124 timeout, 125 server could not start, 126 artifact missing, other = opencode exit code.
# Run it with run_in_background so Claude gets the completion notice; do NOT pipe through head/tail.
set -u
PLUGIN_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="${CLAUDE_PROJECT_DIR:-$PWD}"
. "$PLUGIN_ROOT/scripts/lib/agent-events.sh"; load_agent_env
PORT="${OPENCODE_PORT:-$(grep -m1 'server-port:' "$ROOT/PROJECT.md" | sed -E 's/[^0-9]*([0-9]+).*/\1/')}"; PORT="${PORT:-4096}"
[ "${AGENT_TRANSPORT:-native}" = a2a ] && exec "$PLUGIN_ROOT/scripts/a2a-run.sh" "$@"   # optional A2A transport (docs/guide/reference/a2a-integration.md)
ROLE="${1:?role required}"; PROMPT="${2:?prompt required}"; TITLE="${3:-$ROLE}"
export AGENT_NAME="${AGENT_NAME:-opencode}" AGENT_PHASE="${AGENT_PHASE:-$ROLE}"
TMO="${OPENCODE_RUN_TIMEOUT:-1800}"
BASE="http://127.0.0.1:$PORT"; SID=""; CP=""
[ "${AGENT_MODE:-hybrid}" = claude ] && echo "note: AGENT_MODE=claude but opencode-run.sh was called explicitly; running anyway" >&2
# Abort the server-side session so a retry never runs alongside an orphan (a client kill does not stop it).
abort_session() { [ -n "$SID" ] && curl -s -o /dev/null --max-time 5 -X POST "$BASE/session/$SID/abort" 2>/dev/null; return 0; }
cleanup() { [ -n "$SID" ] && rm -f "$AGENT_BRIDGE_DIR/run-sessions/$SID"; return 0; }
on_signal() { # TaskStop / Ctrl-C on this wrapper
  [ -n "$CP" ] && kill -TERM "$CP" 2>/dev/null
  abort_session; agent_event failed "wrapper terminated by signal (session aborted)"; cleanup; exit 143
}
trap on_signal TERM INT HUP
trap cleanup EXIT
if ! OPENCODE_PORT="$PORT" "$PLUGIN_ROOT/scripts/opencode-server.sh" start >/dev/null 2>&1; then
  agent_event failed "server could not start on :$PORT (see $AGENT_BRIDGE_DIR/opencode-server-$PORT.log)"; exit 125
fi
# Create the session over the API so we know its id (abort + watcher filtering).
SID="$(curl -s --max-time 10 -X POST "$BASE/session?directory=$ROOT" -H 'content-type: application/json' -d "$(jq -nc --arg t "$TITLE" '{title:$t}')" | jq -r '.id // empty' 2>/dev/null)"
if [ -z "$SID" ]; then agent_event failed "could not create a session on :$PORT"; exit 125; fi
export AGENT_SESSION="$SID"
mkdir -p "$AGENT_BRIDGE_DIR/run-sessions"
jq -nc --arg t "${AGENT_TASK:-}" --arg p "$AGENT_PHASE" --arg a "${AGENT_ARTIFACT:-}" --argjson s "$(date +%s)" '{task:$t,phase:$p,artifact:$a,started:$s}' >"$AGENT_BRIDGE_DIR/run-sessions/$SID"
agent_event started "session=$SID role=$ROLE timeout=${TMO}s"
MODEL="$(node -e "try{console.log(require(process.argv[1])[process.argv[2]]||'')}catch{}" "$ROOT/.opencode/roles.json" "$ROLE")"
AGENT_MD="$ROOT/.claude/agents/$ROLE.md"; [ -f "$AGENT_MD" ] || AGENT_MD="$PLUGIN_ROOT/agents/$ROLE.md"
[ -f "$AGENT_MD" ] && PROMPT="Act as the $ROLE agent: first read $AGENT_MD and follow it. $PROMPT"
START=$(date +%s)
timeout --kill-after=10 "$TMO" opencode run --attach "$BASE" --dir "$ROOT" --session "$SID" ${MODEL:+--model "$MODEL"} "$PROMPT" &
CP=$!
wait "$CP"; RC=$?
ELAPSED=$(( $(date +%s) - START ))
case $RC in
  0) ;;
  124) abort_session; agent_event failed "timeout after ${TMO}s (hang or too slow; session aborted)"; exit 124 ;;
  137|143) abort_session
     if [ "$ELAPSED" -ge "$TMO" ]; then agent_event failed "timeout after ${TMO}s (hang or too slow; session aborted)"; exit 124
     else agent_event failed "opencode process killed by signal $((RC-128)) after ${ELAPSED}s (session aborted)"; exit $RC; fi ;;
  *) abort_session
     if curl -s -o /dev/null --max-time 2 "$BASE/"; then agent_event failed "opencode exited with code $RC (session aborted)"
     else agent_event failed "opencode server down (exit $RC)"; fi; exit $RC ;;
esac
if [ -n "${AGENT_ARTIFACT:-}" ]; then
  A="$AGENT_ARTIFACT"; case "$A" in /*) ;; *) A="$ROOT/$A" ;; esac
  if [ ! -s "$A" ] || [ "$(stat -c %Y "$A")" -lt "$START" ]; then
    agent_event failed "artifact missing or not updated: $AGENT_ARTIFACT"; exit 126
  fi
fi
agent_event done "exit 0 in ${ELAPSED}s"
