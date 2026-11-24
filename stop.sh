#!/usr/bin/env bash
# Stop the backend, website and public link started by ./start.sh.
# Only processes recorded in .run/*.pid (plus this app's own ports) are stopped —
# other projects on this computer are never touched.
ROOT="$(cd "$(dirname "$0")" && pwd)"
RUN="$ROOT/.run"
BACKEND_PORT="${BACKEND_PORT:-8001}"
FRONTEND_PORT="${FRONTEND_PORT:-3100}"
QUIET=0; [ "${1:-}" = "--quiet" ] && QUIET=1

say() { [ "$QUIET" = 1 ] || echo "$@"; }

for name in caffeinate tunnel frontend backend; do
  f="$RUN/$name.pid"
  if [ -f "$f" ]; then
    pid=$(cat "$f")
    if kill -0 "$pid" 2>/dev/null; then
      pkill -TERM -P "$pid" 2>/dev/null   # child processes (e.g. next-server under npx)
      kill "$pid" 2>/dev/null && say "  stopped $name"
    fi
    rm -f "$f"
  fi
done

# Anything of ours still holding the app's ports (e.g. started by hand earlier).
for port in "$FRONTEND_PORT" "$BACKEND_PORT"; do
  for pid in $(lsof -nP -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null); do
    cmd=$(ps -o command= -p "$pid" 2>/dev/null)
    case "$cmd" in
      *uvicorn*app.main:app*|*next*|*node*) kill "$pid" 2>/dev/null && say "  stopped process on port $port" ;;
    esac
  done
done
# This app's tunnel only (matched by its own binary path and target port).
pkill -f "cloudflared-dl/cloudflared tunnel .*localhost:$FRONTEND_PORT" 2>/dev/null && say "  stopped public link"
sleep 1
say "Stopped."
