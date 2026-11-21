#!/usr/bin/env bash
# Watch the opencode server SSE stream (GET /event) and turn it into agent events, scoped to sessions started by opencode-run.sh.
# Usage: scripts/opencode-watch.sh        -> run with Claude `Monitor`; each stdout line = one notification.
# Env: OPENCODE_PORT, WATCH_HEARTBEAT_TIMEOUT (default 35s; server heartbeat is every 10s),
#      AGENT_STALL_SECONDS (default 300), WATCH_PROGRESS_INTERVAL (default 20), WATCH_SESSION=<id> (extra session to follow), AGENT_BRIDGE_DIR
# Sessions are known through <bridge dir>/run-sessions/<sessionID> (written by opencode-run.sh). Events of other sessions are ignored.
# Emits (also appended to events.jsonl; stdout only for the lines marked *):
#   session.error -> failed* ; permission.asked / question.asked -> blocked* ; session.status retry -> blocked* (usage/quota limit -> failed*) ; session.idle -> progress "session idle"* ;
#   throttled progress (tool calls, files edited, last tool, elapsed; at most 1 per 20 s and only when changed) -> events.jsonl only ;
#   no activity for AGENT_STALL_SECONDS -> blocked "stalled"* ; no heartbeat for N s -> failed "hang"* ; stream closed -> failed "server-down"* (exit 2).
set -u
PLUGIN_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="${CLAUDE_PROJECT_DIR:-$PWD}"
. "$PLUGIN_ROOT/scripts/lib/agent-events.sh"; load_agent_env
PORT="${OPENCODE_PORT:-$(grep -m1 'server-port:' "$ROOT/PROJECT.md" | sed -E 's/[^0-9]*([0-9]+).*/\1/')}"; PORT="${PORT:-4096}"
HB="${WATCH_HEARTBEAT_TIMEOUT:-35}"; STALL="${AGENT_STALL_SECONDS:-300}"; PINT="${WATCH_PROGRESS_INTERVAL:-20}"
RS="$AGENT_BRIDGE_DIR/run-sessions"
export AGENT_NAME=opencode-watch AGENT_PHASE="${AGENT_PHASE:-watch}"
declare -A ncalls last_act last_prog changed idle stalled lasttool started
declare -A edited
declare -A retrymsg  # last provider retry message per session (dedupe)
now() { date +%s; }
declare -A META   # run-session file content cached (the wrapper deletes the file when it ends)
declare -A PARENT # subagent (task tool) child session -> parent session; children inherit the run's identity
root() { local s="$1" i=0; while [ -n "${PARENT[$s]:-}" ] && [ $i -lt 10 ]; do s="${PARENT[$s]}"; i=$((i+1)); done; echo "$s"; }
meta() { [ -n "$1" ] || return 0; local s; s="$(root "$1")"; [ -f "$RS/$s" ] && META[$s]="$(cat "$RS/$s" 2>/dev/null)"; echo "${META[$s]:-}" | jq -r --arg k "$2" '.[$k] // empty' 2>/dev/null; }
known() { local s; s="$(root "$1")"; [ -f "$RS/$s" ] || [ "${WATCH_SESSION:-}" = "$s" ]; }
# emit <sid> <event> <reason> <print:0|1> [artifact]
emit() {
  local sid="$1" ev="$2" why="$3" pr="$4" art="${5:-}" t p
  t="$(meta "$sid" task)"; p="$(meta "$sid" phase)"
  AGENT_TASK="${t:-${AGENT_TASK:-}}" AGENT_PHASE="${p:-watch}" AGENT_SESSION="$sid" agent_event "$ev" "$why" "$art"
  [ "$pr" = 1 ] && echo "[opencode] $ev: $why (task=${t:-?} phase=${p:-?} session=$sid)"
  return 0
}
touch_session() { # sid: register activity
  local sid="$1"; last_act[$sid]="$(now)"; idle[$sid]=0; stalled[$sid]=0; [ -n "${started[$sid]:-}" ] || started[$sid]="$(now)"
}
progress() { # sid [force]: throttled progress event, only when something changed
  local sid="$1" n; n="$(now)"
  [ "${changed[$sid]:-0}" = 1 ] || return 0
  [ $(( n - ${last_prog[$sid]:-0} )) -ge "$PINT" ] || return 0
  local t cnt=0 k art=""; t="$(meta "$sid" task)"
  for k in "${!edited[@]}"; do [ "${k%%|*}" = "$sid" ] && cnt=$((cnt+1)); done
  [ -n "$t" ] && art="$(ls -t "$ROOT/docs/tasks/$t/handoff/"* 2>/dev/null | head -1)"
  [ -n "$art" ] && [ -f "$RS/$sid" ] && [ ! "$art" -nt "$RS/$sid" ] && art=""
  emit "$sid" progress "tools=${ncalls[$sid]:-0} files_edited=$cnt last=${lasttool[$sid]:-none} elapsed=$(( n - ${started[$sid]:-$n} ))s" 0 "${art#$ROOT/}"
  last_prog[$sid]="$n"; changed[$sid]=0
}
exec {FD}< <(exec curl -sN --no-buffer "http://127.0.0.1:$PORT/event" 2>/dev/null); CURL_PID=$!
trap 'kill $CURL_PID 2>/dev/null' EXIT
AGENT_SESSION="" agent_event progress "watching :$PORT"
LAST_LINE="$(now)"
while true; do
  IFS= read -r -t 5 -u "$FD" line; rc=$?
  n="$(now)"
  if [ $rc -ne 0 ]; then
    if [ $rc -le 128 ]; then emit "" failed "server-down: event stream closed on :$PORT" 1; exit 2; fi
    if [ $(( n - LAST_LINE )) -ge "$HB" ]; then emit "" failed "hang: no heartbeat for ${HB}s on :$PORT" 1; exit 2; fi
  else
    LAST_LINE="$n"
  fi
  # periodic: discover sessions, stall rule, throttled progress
  for f in "$RS"/*; do [ -f "$f" ] || continue; s="${f##*/}"; [ -n "${last_act[$s]:-}" ] || { touch_session "$s"; started[$s]="$(stat -c %Y "$f")"; META[$s]="$(cat "$f" 2>/dev/null)"; }; done
  for s in "${!last_act[@]}"; do
    if ! known "$s"; then unset "last_act[$s]" "ncalls[$s]" "changed[$s]" "idle[$s]" "stalled[$s]"; continue; fi
    if [ "${idle[$s]:-0}" = 0 ] && [ "${stalled[$s]:-0}" = 0 ] && [ $(( n - last_act[$s] )) -ge "$STALL" ]; then
      stalled[$s]=1; emit "$s" blocked "stalled: no agent activity for $(( n - last_act[$s] ))s (limit ${STALL}s); last=${lasttool[$s]:-none}" 1
    fi
    progress "$s"
  done
  [ $rc -ne 0 ] && continue
  case "$line" in data:*) ;; *) continue ;; esac
  j="${line#data: }"
  # a subagent session spawned by a watched run: adopt it so its questions/activity are not invisible
  case "$j" in *'"type":"session.created"'*|*'"type":"session.updated"'*)
    IFS=$'\t' read -r cid pid < <(echo "$j" | jq -r '[.properties.info.id // "", .properties.info.parentID // ""] | @tsv' 2>/dev/null)
    if [ -n "$pid" ] && [ -n "$cid" ] && [ -z "${PARENT[$cid]:-}" ] && known "$pid"; then PARENT[$cid]="$pid"; touch_session "$pid"; fi
    continue ;; esac
  [[ "$line" =~ \"sessionID\":\"(ses_[A-Za-z0-9]+)\" ]] || continue
  sid="${BASH_REMATCH[1]}"; known "$sid" || continue
  # activity of a child counts as activity of the watched run (no false "stalled" while a subagent works)
  [ -n "${PARENT[$sid]:-}" ] && { csid="$sid"; sid="$(root "$sid")"; } || csid="$sid"
  case "$j" in
    *'"type":"question.asked"'*)
      emit "$sid" blocked "$(echo "$j" | jq -r '.properties as $p | "question " + ($p.id // "?") + " needs an answer: " + ([$p.questions[]? | (.question // "?") + " [options: " + ([.options[]? | .label] | join(" | ")) + "]" + (if .multiple then " (multi)" else "" end)] | join(" || ")) + " -> scripts/opencode-answer.sh question " + ($p.id // "?") + " \"<label>\""')" 1; touch_session "$sid" ;;
    *'"type":"question.replied"'*|*'"type":"question.rejected"'*|*'"type":"permission.replied"'*) touch_session "$sid" ;;
    *'"type":"session.error"'*) emit "$sid" failed "$(echo "$j" | jq -r '"session error: " + ((.properties.error.data.message // .properties.error.name // "unknown") | tostring)')" 1; touch_session "$sid" ;;
    *'"type":"permission.asked"'*) emit "$sid" blocked "$(echo "$j" | jq -r '"permission " + (.properties.id // "?") + " (" + (.properties.permission // "?") + ") needs an answer: " + (.properties.metadata.command // ((.properties.patterns // []) | join(" "))) + " -> scripts/opencode-answer.sh permission " + (.properties.id // "?") + " once|always|reject"')" 1; touch_session "$sid" ;;
    *'"type":"session.idle"'*) [ "$csid" != "$sid" ] && { touch_session "$sid"; continue; }; idle[$sid]=1; emit "$sid" progress "session idle" 1 ;;
    *'"type":"message.part.updated"'*'"type":"tool"'*'"status":"running"'*)
      touch_session "$sid"
      IFS=$'\t' read -r tool target < <(echo "$j" | jq -r '.properties.part | [.tool, ((.state.input.filePath // .state.input.command // .state.input.pattern // .state.input.url // "") | tostring | .[0:80])] | @tsv')
      ncalls[$sid]=$(( ${ncalls[$sid]:-0} + 1 )); lasttool[$sid]="$tool ${target//$'\n'/ }"; changed[$sid]=1
      case "$tool" in edit|write|patch|multiedit) [ -n "$target" ] && edited["$sid|$target"]=1 ;; esac
      progress "$sid" ;;
    *'"type":"session.status"'*'"type":"retry"'*)
      # provider error being retried (rate/usage limit, overload): opencode retries silently, so surface it once per message
      m="$(echo "$j" | jq -r '.properties.status | "attempt " + ((.attempt // 0) | tostring) + ": " + ((.message // "?") | .[0:220])')"
      key="${m#*: }"
      if [ "${retrymsg[$sid]:-}" != "$key" ]; then
        retrymsg[$sid]="$key"
        case "$key" in *[Uu]sage\ limit*|*[Qq]uota*|*[Ii]nsufficient*|*credit*) emit "$sid" failed "provider limit: $m (no progress until the limit resets; abort and fall back)" 1 ;;
          *) emit "$sid" blocked "provider retry: $m" 1 ;; esac
      fi
      touch_session "$sid" ;;
    *'"type":"session.status"'*idle*) ;;
    *'"type":"message.part'*|*'"type":"session.status"'*|*'"type":"message.updated"'*) touch_session "$sid" ;;
  esac
done
