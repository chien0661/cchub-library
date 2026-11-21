#!/usr/bin/env bash
# Print the resolved executor mode: env first, then .env (only AGENT_* keys), default hybrid.
# Usage: scripts/agent-mode.sh            -> hybrid|claude
#        scripts/agent-mode.sh TEST       -> executor for a role: opencode|claude (AGENT_EXECUTOR_<ROLE>, else from mode; implementation+test -> opencode in hybrid)
. "$(dirname "$0")/lib/agent-events.sh"; load_agent_env
MODE="${AGENT_MODE:-hybrid}"
[ -z "${1:-}" ] && { echo "$MODE"; exit 0; }
[ "$1" = --transport ] && { echo "${AGENT_TRANSPORT:-native}"; exit 0; }   # native (opencode-run.sh over opencode HTTP API) | a2a (a2a-run.sh)
R="$(echo "$1" | tr 'a-z-' 'A-Z_')"; V="AGENT_EXECUTOR_$R"
if [ -n "${!V:-}" ]; then echo "${!V}"
elif [ "$MODE" = claude ]; then echo claude
else case "$R" in CODE_IMPLEMENTATION|TEST) echo opencode ;; *) echo claude ;; esac; fi
