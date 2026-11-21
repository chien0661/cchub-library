#!/usr/bin/env bash
# Manage the optional A2A front of the opencode server (wrapper: opencode-a2a, Apache-2.0, third party).
# Usage: scripts/a2a-server.sh install|start|stop|restart|status|token
#   install  create .agent-bridge/a2a/venv (Python >= 3.11; uses uv to fetch CPython 3.12 if the system Python is older) + pip install opencode-a2a==$A2A_WRAPPER_VERSION
#   start    start opencode server (scripts/opencode-server.sh) if needed, then the wrapper on 127.0.0.1:$A2A_PORT (default 8000) with a bearer token
#   status   exit 0 running, 2 dead/stopped (stale pid)
#   token    print the path of the token file (never the token)
# Everything lives in .agent-bridge/a2a/ (gitignored). The wrapper never listens on a public interface unless A2A_HOST is changed by you.
set -u
PLUGIN_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="${CLAUDE_PROJECT_DIR:-$PWD}"
. "$PLUGIN_ROOT/scripts/lib/agent-events.sh"
D="$AGENT_BRIDGE_DIR/a2a"; VENV="$D/venv"; PIDF="$D/wrapper.pid"; LOG="$D/wrapper.log"; TOKF="$D/token"
VER="${A2A_WRAPPER_VERSION:-1.4.0}"; PORT="${A2A_PORT:-8000}"; HOST="${A2A_HOST:-127.0.0.1}"
OCPORT="${OPENCODE_PORT:-$(grep -m1 'server-port:' "$ROOT/PROJECT.md" 2>/dev/null | sed -E 's/[^0-9]*([0-9]+).*/\1/')}"; OCPORT="${OCPORT:-4096}"
mkdir -p "$D"

# alive: numeric pid, process exists AND its command line is our wrapper (a reused pid is never treated as ours, never signaled)
alive() {
  local pid; pid="$(cat "$PIDF" 2>/dev/null)"
  [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null && tr '\0' ' ' <"/proc/$pid/cmdline" 2>/dev/null | grep -q 'opencode-a2a'
}

find_py() { for c in python3.13 python3.12 python3.11 python3; do
  command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys;sys.exit(0 if sys.version_info>=(3,11) else 1)' 2>/dev/null && { command -v "$c"; return 0; }; done; return 1; }

install() {
  # uv venvs have no pip, so read the version from the package metadata
  if [ -x "$VENV/bin/opencode-a2a" ] && [ "$("$VENV/bin/python" -c 'import importlib.metadata as m;print(m.version("opencode-a2a"))' 2>/dev/null)" = "$VER" ]; then echo "installed: opencode-a2a $VER"; return 0; fi
  [ -e "$VENV" ] && rm -rf "$VENV"   # wrong or broken version: rebuild
  local py; py="$(find_py || true)"
  if [ -n "$py" ]; then "$py" -m venv "$VENV" || return 1
  else
    echo "no Python >= 3.11 found; fetching CPython 3.12 with uv (kept inside $D)"
    python3 -m venv "$D/bootstrap" && "$D/bootstrap/bin/pip" -q install uv || return 1
    UV_PYTHON_INSTALL_DIR="$D/pythons" "$D/bootstrap/bin/uv" venv --python 3.12 "$VENV" || return 1
  fi
  if [ -x "$VENV/bin/pip" ]; then "$VENV/bin/pip" -q install "opencode-a2a==$VER" || return 1
  else UV_PYTHON_INSTALL_DIR="$D/pythons" "$D/bootstrap/bin/uv" pip install --python "$VENV/bin/python" "opencode-a2a==$VER" || return 1; fi
  echo "installed: opencode-a2a $VER"
}

ensure_token() { [ -s "$TOKF" ] || { umask 077; node -e 'process.stdout.write(require("crypto").randomBytes(24).toString("hex"))' >"$TOKF"; }; chmod 600 "$TOKF"; }

start() {
  # one starter at a time (parallel runners): install, token, pid file and port are one critical section
  exec 9>"$D/start.lock"; flock 9 || { echo "could not lock $D/start.lock"; return 125; }
  # the backend must be up even when the wrapper already is (it can be stopped independently)
  OPENCODE_PORT="$OCPORT" "$PLUGIN_ROOT/scripts/opencode-server.sh" start >/dev/null 2>&1 9>&- || { echo "opencode server did not start on :$OCPORT"; return 125; }
  if alive; then echo "running (pid $(cat "$PIDF")) on $HOST:$PORT"; return 0; fi
  rm -f "$PIDF"   # stale or foreign pid: drop it without signaling
  install || { echo "install failed"; return 125; }
  ensure_token
  local tok; tok="$(cat "$TOKF")"
  # something else already listens on our port (e.g. an orphan from an old run): refuse instead of probing it and calling that "started"
  if (exec 3<>"/dev/tcp/$HOST/$PORT") 2>/dev/null; then echo "port $HOST:$PORT is already in use by another process (not our wrapper); stop it or set A2A_PORT"; return 125; fi
  # The launched shell writes its OWN pid then execs the wrapper (same pid). Using $! would record setsid's parent, which exits at once.
  ( cd "$ROOT" && export A2A_STATIC_AUTH_CREDENTIALS="[{\"scheme\":\"bearer\",\"token\":\"$tok\",\"principal\":\"automation\"}]" \
      OPENCODE_BASE_URL="http://127.0.0.1:$OCPORT" OPENCODE_WORKSPACE_ROOT="$ROOT" \
      A2A_TASK_STORE_DATABASE_URL="sqlite+aiosqlite:///$D/tasks.db" A2A_HOST="$HOST" A2A_PORT="$PORT" A2A_PUBLIC_URL="http://$HOST:$PORT"
    setsid bash -c 'echo $$ >"$1"; exec "$2" serve' _ "$PIDF" "$VENV/bin/opencode-a2a" >"$LOG" 2>&1 </dev/null 9>&- & )
  for _ in $(seq 1 30); do
    alive || { sleep 1; continue; }   # our pid must be alive AND answering: a foreign listener never counts
    curl -s -o /dev/null --max-time 2 "http://$HOST:$PORT/.well-known/agent-card.json" && { echo "started (pid $(cat "$PIDF")) on $HOST:$PORT"; return 0; }
    sleep 1
  done
  agent_event failed "a2a wrapper did not become ready on $HOST:$PORT (see $LOG)"; echo "wrapper did not start; see $LOG"; return 125
}

stop() { alive && kill "$(cat "$PIDF")" 2>/dev/null; sleep 1; alive && kill -9 "$(cat "$PIDF")" 2>/dev/null; rm -f "$PIDF"; echo stopped; }

status() {
  if alive; then echo "running (pid $(cat "$PIDF")) on $HOST:$PORT, opencode :$OCPORT"; return 0; fi
  if [ -f "$PIDF" ]; then agent_event failed "a2a wrapper is dead (stale pid $(cat "$PIDF"))"; echo "dead (stale pid $(cat "$PIDF"))"; return 2; fi
  echo "stopped"; return 2
}

case "${1:-status}" in
  install) install ;; start) start ;; stop) stop ;;
  restart) stop; start ;; status) status ;;
  token) ensure_token; echo "$TOKF" ;;
  *) echo "usage: $0 install|start|stop|restart|status|token"; exit 2 ;;
esac
