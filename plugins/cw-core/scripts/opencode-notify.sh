#!/usr/bin/env bash
# Wake the opencode TUI attached to the background server. Usage: scripts/opencode-notify.sh ["text"]
PLUGIN_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="${CLAUDE_PROJECT_DIR:-$PWD}"
PORT="$(grep -m1 'server-port:' "$ROOT/PROJECT.md" | sed -E 's/[^0-9]*([0-9]+).*/\1/')"; PORT="${PORT:-4096}"
TEXT="${1:-[agent-bridge] New message from claude. Call read_inbox and act on it.}"
B="http://127.0.0.1:$PORT"
curl -s -X POST "$B/tui/append-prompt" -H 'content-type: application/json' -d "$(node -e 'console.log(JSON.stringify({text:process.argv[1]}))' "$TEXT")" >/dev/null &&
curl -s -X POST "$B/tui/submit-prompt" >/dev/null && echo woken
