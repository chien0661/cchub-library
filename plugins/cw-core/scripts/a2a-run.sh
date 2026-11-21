#!/usr/bin/env bash
# A2A transport for opencode phases. Same usage, env, events and exit codes as scripts/opencode-run.sh.
# Usage: scripts/a2a-run.sh <role> "<prompt>" [title]      (run with run_in_background; do NOT pipe through head/tail)
# Starts the opencode server + A2A wrapper when A2A_URL is not set (local managed mode); with A2A_URL set it only talks to that agent.
# Exit: 0 ok | 124 timeout/stall | 125 server down or unauthorized | 126 artifact missing | 1 failed | 3 blocked (needs input)
set -u
PLUGIN_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="${CLAUDE_PROJECT_DIR:-$PWD}"
. "$PLUGIN_ROOT/scripts/lib/agent-events.sh"; load_agent_env
export AGENT_NAME="${AGENT_NAME:-opencode}" AGENT_PHASE="${AGENT_PHASE:-${1:-}}"
if [ -z "${A2A_URL:-}" ] && ! grep -qE '^(export +)?A2A_URL=' "$ROOT/.env" 2>/dev/null; then
  if ! "$PLUGIN_ROOT/scripts/a2a-server.sh" start >/dev/null 2>&1; then
    agent_event failed "a2a wrapper could not start (see $AGENT_BRIDGE_DIR/a2a/wrapper.log)"; exit 125
  fi
fi
exec node "$PLUGIN_ROOT/scripts/a2a-run.mjs" "$@"
