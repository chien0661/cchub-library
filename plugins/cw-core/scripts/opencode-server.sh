#!/usr/bin/env bash
# Manage the background opencode server used when Claude Code orchestrates.
# Usage: scripts/opencode-server.sh start|stop|restart|status   (OPENCODE_PORT overrides the port)
# status exit codes: 0 running, 1 not running, 2 dead (pid file present but server not answering; writes a failed event)
set -u
PLUGIN_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="${CLAUDE_PROJECT_DIR:-$PWD}"
. "$PLUGIN_ROOT/scripts/lib/agent-events.sh"
PORT="${OPENCODE_PORT:-$(grep -m1 'server-port:' "$ROOT/PROJECT.md" | sed -E 's/[^0-9]*([0-9]+).*/\1/')}"; PORT="${PORT:-4096}"
DIR="$AGENT_BRIDGE_DIR"; PID="$DIR/opencode-server-$PORT.pid"; LOG="$DIR/opencode-server-$PORT.log"
LEGACY="$DIR/opencode-server.pid"   # legacy single-server pid file, only valid for the default port 4096
mkdir -p "$DIR"
alive() { curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$PORT/"; }
pidfiles() { echo "$PID"; [ "$PORT" = 4096 ] && echo "$LEGACY"; }
# Echo "<pid>" of the first pid file that exists (non-empty), else nothing.
recorded_pid() { local f; for f in $(pidfiles); do [ -s "$f" ] && { cat "$f"; return; }; done; }
# Server not answering but a pid file exists -> it died (or hangs). Report + failed event, drop the pid files.
report_dead() {
  local pid; pid="$(recorded_pid)"; [ -n "$pid" ] || return 1
  local why="stale pid $pid"; [ -n "$(ps -p "$pid" -o pid= 2>/dev/null)" ] && why="pid $pid alive but not answering"
  echo "dead ($why)"
  AGENT_NAME=opencode-server agent_event failed "opencode server on :$PORT is dead ($why)"
  rm -f $(pidfiles); return 0
}
case "${1:-status}" in
  start)
    if alive; then echo "already running on :$PORT"; exit 0; fi
    report_dead >/dev/null   # a run that depends on this server gets a failed event before the restart
    EV="$AGENT_EVENTS_FILE"; [ -f "$EV" ] && [ "$(stat -c %s "$EV")" -gt 1048576 ] && mv -f "$EV" "$EV.old"
    node "$PLUGIN_ROOT/scripts/sync-opencode.js" >/dev/null
    (cd "$ROOT" && setsid nohup opencode serve --port "$PORT" >"$LOG" 2>&1 &)
    for _ in $(seq 1 30); do alive && { pgrep -f "opencode serve --port $PORT( |\$)" | head -1 >"$PID"; echo "started on :$PORT (pid $(cat "$PID"))"; exit 0; }; sleep 1; done
    echo "failed to start; see $LOG" >&2; exit 1 ;;
  stop)
    pid="$(recorded_pid)"
    [ -z "$pid" ] && pid="$(pgrep -f "opencode serve --port $PORT( |\$)" | head -1)"
    if [ -n "$pid" ] && ! ps -o args= -p "$pid" 2>/dev/null | grep -q "opencode serve --port $PORT"; then pid="$(pgrep -f "opencode serve --port $PORT( |\$)" | head -1)"; fi
    if [ -n "$pid" ] && kill "$pid" 2>/dev/null; then rm -f $(pidfiles); echo stopped; else rm -f $(pidfiles); echo "not running"; fi ;;
  restart) "$0" stop; sleep 1; "$0" start ;;
  status)
    if alive; then echo "running on :$PORT"
    elif report_dead; then exit 2
    else echo "not running"; exit 1; fi ;;
esac
