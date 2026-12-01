#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Premium Price Intelligence — start everything with one command.
#
#   ./start.sh              backend + website + public share link
#   ./start.sh --local      backend + website only (no public link)
#   ./start.sh --build      rebuild the website first (after code changes)
#   ./stop.sh               stop everything this script started
#
# Logs: .run/backend.log, .run/frontend.log, .run/tunnel.log
# ---------------------------------------------------------------------------
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
RUN="$ROOT/.run"
BACKEND_PORT="${BACKEND_PORT:-8001}"
FRONTEND_PORT="${FRONTEND_PORT:-3100}"
CLOUDFLARED="${CLOUDFLARED:-$HOME/.local/share/cloudflared-dl/cloudflared}"
SHARE=1
BUILD=0
for arg in "$@"; do
  case "$arg" in
    --local) SHARE=0 ;;
    --build) BUILD=1 ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "Unknown option: $arg (try --help)"; exit 1 ;;
  esac
done

bold() { printf "\033[1m%s\033[0m\n" "$*"; }
ok()   { printf "  \033[32m✓\033[0m %s\n" "$*"; }
warn() { printf "  \033[33m!\033[0m %s\n" "$*"; }
fail() { printf "  \033[31m✗\033[0m %s\n" "$*"; exit 1; }

mkdir -p "$RUN"
bold "Premium Price Intelligence · Team Delta Y"

# ---- stop anything this script started before -----------------------------
"$ROOT/stop.sh" --quiet || true

# ---- backend ----------------------------------------------------------------
cd "$ROOT/backend"
if [ ! -x .venv/bin/uvicorn ]; then
  warn "Setting up the Python environment (first run only)…"
  if command -v uv >/dev/null; then uv venv -q .venv --python 3.12 && uv pip install -q -p .venv/bin/python -r requirements.txt
  else python3 -m venv .venv && .venv/bin/pip install -q -r requirements.txt; fi
fi
PPI_CORS_ORIGINS="http://localhost:$FRONTEND_PORT" nohup .venv/bin/uvicorn app.main:app \
  --host 127.0.0.1 --port "$BACKEND_PORT" > "$RUN/backend.log" 2>&1 &
echo $! > "$RUN/backend.pid"

# ---- website ----------------------------------------------------------------
cd "$ROOT/frontend"
if [ ! -d node_modules ]; then warn "Installing website packages (first run only)…"; npm install --no-audit --no-fund >/dev/null; fi
if [ "$BUILD" = 1 ] || [ ! -f .next/BUILD_ID ]; then
  warn "Building the website…"
  NEXT_TELEMETRY_DISABLED=1 npx next build > "$RUN/build.log" 2>&1 || fail "Website build failed — see .run/build.log"
fi
NEXT_TELEMETRY_DISABLED=1 nohup npx next start -H 0.0.0.0 -p "$FRONTEND_PORT" > "$RUN/frontend.log" 2>&1 &
echo $! > "$RUN/frontend.pid"

# ---- wait until both answer ---------------------------------------------------
for _ in $(seq 1 60); do curl -s -m 2 "http://127.0.0.1:$BACKEND_PORT/api/health" >/dev/null && break; sleep 0.5; done
curl -s -m 2 "http://127.0.0.1:$BACKEND_PORT/api/health" >/dev/null && ok "Backend running" || fail "Backend didn't start — see .run/backend.log"
for _ in $(seq 1 60); do code=$(curl -s -m 2 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$FRONTEND_PORT/" || true); [ "$code" != "000" ] && break; sleep 0.5; done
[ "$code" != "000" ] && ok "Website running" || fail "Website didn't start — see .run/frontend.log"

SITE_USER=$(grep -E '^SITE_USER=' "$ROOT/frontend/.env.local" 2>/dev/null | cut -d= -f2- || true)
SITE_PASSWORD=$(grep -E '^SITE_PASSWORD=' "$ROOT/frontend/.env.local" 2>/dev/null | cut -d= -f2- || true)
LAN_IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || hostname -I 2>/dev/null | awk '{print $1}' || true)

# ---- public share link ---------------------------------------------------------
PUBLIC=""
if [ "$SHARE" = 1 ]; then
  if [ -z "$SITE_PASSWORD" ]; then
    warn "No SITE_PASSWORD in frontend/.env.local — refusing to create a public link without a password."
  elif [ ! -x "$CLOUDFLARED" ] && ! command -v cloudflared >/dev/null; then
    warn "cloudflared not found — skipping the public link (see docs in README)."
  else
    [ -x "$CLOUDFLARED" ] || CLOUDFLARED="$(command -v cloudflared)"
    nohup "$CLOUDFLARED" tunnel --no-autoupdate --url "http://localhost:$FRONTEND_PORT" > "$RUN/tunnel.log" 2>&1 &
    echo $! > "$RUN/tunnel.pid"
    for _ in $(seq 1 40); do PUBLIC=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$RUN/tunnel.log" | grep -v '//api\.' | head -1 || true); grep -qE 'failed to (request|provision)|provisioning failed' "$RUN/tunnel.log" && break; [ -n "$PUBLIC" ] && break; sleep 0.5; done
    if [ -n "$PUBLIC" ]; then
      # Wait until the new address is live on the internet (checked via Cloudflare's DNS).
      HOST=${PUBLIC#https://}
      LIVE=0
      for _ in $(seq 1 45); do
        IP=$(dig +short @1.1.1.1 "$HOST" A 2>/dev/null | head -1)
        if [ -n "$IP" ] && [ "$(curl -s -m 8 --resolve "$HOST:443:$IP" -o /dev/null -w '%{http_code}' "$PUBLIC/login" || true)" = "200" ]; then LIVE=1; break; fi
        sleep 2
      done
      [ "$LIVE" = 1 ] && ok "Public link ready (login required)" || warn "Public link created but not answering yet — give it a minute"
      # Keep the Mac awake while sharing (stops when the tunnel stops). Closing the lid still sleeps.
      command -v caffeinate >/dev/null && { nohup caffeinate -i -w "$(cat "$RUN/tunnel.pid")" >/dev/null 2>&1 & echo $! > "$RUN/caffeinate.pid"; }
    else
      warn "Couldn't create a public link — see .run/tunnel.log"
    fi
  fi
fi

# ---- summary -------------------------------------------------------------------
echo
bold "Open the app"
echo "  This computer:     http://localhost:$FRONTEND_PORT"
[ -n "$LAN_IP" ] && echo "  Same Wi-Fi:        http://$LAN_IP:$FRONTEND_PORT"
[ -n "$PUBLIC" ] && echo "  Anywhere (share):  $PUBLIC"
if [ -n "$SITE_PASSWORD" ]; then
  echo
  bold "Login"
  echo "  Username: ${SITE_USER:-team}"
  echo "  Password: $SITE_PASSWORD"
fi
echo
echo "  Stop everything:   ./stop.sh"
[ -n "$PUBLIC" ] && echo "  The public link changes every time you run ./start.sh."
echo "$PUBLIC" > "$RUN/public_url"
