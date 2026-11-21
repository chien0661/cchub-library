#!/usr/bin/env bash
# Answer an opencode agent that is waiting on the user, without aborting its session.
# Usage:
#   scripts/opencode-answer.sh list                                   pending questions + permissions (JSON lines)
#   scripts/opencode-answer.sh question <requestID> "<label>" ["<label2>" ...]   one label per question, in order
#                                                                     (multi-select: join labels with "||")
#   scripts/opencode-answer.sh reject <requestID> ["<message>"]       dismiss a question
#   scripts/opencode-answer.sh permission <requestID> once|always|reject ["<message>"]
# The watcher (opencode-watch.sh) prints the requestID in its "blocked: question/permission" line.
# Every answer is logged to .agent-bridge/events.jsonl (event "answered") for the audit trail.
set -euo pipefail
PLUGIN_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="${CLAUDE_PROJECT_DIR:-$PWD}"
. "$PLUGIN_ROOT/scripts/lib/agent-events.sh"; load_agent_env
PORT="${OPENCODE_PORT:-$(grep -m1 'server-port:' "$ROOT/PROJECT.md" | sed -E 's/[^0-9]*([0-9]+).*/\1/')}"; PORT="${PORT:-4096}"
BASE="http://127.0.0.1:$PORT"
export AGENT_NAME="${AGENT_NAME:-claude}" AGENT_PHASE="${AGENT_PHASE:-answer}"

post() { # path json -> prints body, fails on non-2xx
  local out code
  out="$(curl -s --max-time 10 -w '\n%{http_code}' -X POST "$BASE$1" -H 'content-type: application/json' -d "$2")"
  code="${out##*$'\n'}"; out="${out%$'\n'*}"
  [[ "$code" =~ ^2 ]] || { echo "HTTP $code: $out" >&2; exit 1; }
  echo "${out:-ok}"
}

cmd="${1:-}"; shift || true
case "$cmd" in
  list)
    curl -s --max-time 10 "$BASE/question" | jq -c '.[]? | {kind:"question", id, sessionID, questions:[.questions[]? | {question, options:[.options[]?.label], multiple}]}'
    curl -s --max-time 10 "$BASE/permission" | jq -c '.[]? | {kind:"permission", id, sessionID, permission, patterns, command:.metadata.command}'
    ;;
  question)
    id="${1:?requestID required}"; shift; [ $# -ge 1 ] || { echo "at least one answer label required" >&2; exit 2; }
    answers="$(printf '%s\n' "$@" | jq -R 'split("||")' | jq -sc '.')"
    post "/question/$id/reply" "$(jq -nc --argjson a "$answers" '{answers:$a}')" >/dev/null
    AGENT_SESSION="" agent_event answered "question $id -> $(printf '%s; ' "$@")"
    echo "answered question $id"
    ;;
  reject)
    id="${1:?requestID required}"
    post "/question/$id/reject" '{}' >/dev/null
    AGENT_SESSION="" agent_event answered "question $id rejected ${2:-}"
    echo "rejected question $id"
    ;;
  permission)
    id="${1:?requestID required}"; r="${2:?once|always|reject required}"
    case "$r" in once|always|reject) ;; *) echo "reply must be once|always|reject" >&2; exit 2 ;; esac
    post "/permission/$id/reply" "$(jq -nc --arg r "$r" --arg m "${3:-}" '{reply:$r} + (if $m != "" then {message:$m} else {} end)')" >/dev/null
    AGENT_SESSION="" agent_event answered "permission $id -> $r"
    echo "answered permission $id: $r"
    ;;
  *) sed -n '2,10p' "$0"; exit 2 ;;
esac
