#!/usr/bin/env bash
set -euo pipefail

FORGE_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "=== Starting FORGE Mine ==="
docker compose -f "$FORGE_DIR/mine/docker-compose.yml" up -d

echo ""
echo "=== Starting FORGE Studio (backend) ==="
docker compose -f "$FORGE_DIR/studio/docker-compose.yml" up -d

echo ""
echo "=== Starting FORGE Studio (frontend) ==="
cd "$FORGE_DIR/studio/web"

# 清理残留的 next dev 进程
OLD_PID=$(lsof -ti :3000 2>/dev/null || true)
if [ -n "$OLD_PID" ]; then
  echo "  Killing old Next.js dev server (PID: $OLD_PID)..."
  kill "$OLD_PID" 2>/dev/null || true
  sleep 1
fi

if [ ! -d node_modules ]; then
  npm install
fi
npm run dev &
NEXT_PID=$!

echo ""
echo "=== FORGE is running ==="
echo "  Mine API:     http://localhost:8000"
echo "  Studio API:   http://localhost:8001"
echo "  Studio Nginx: http://localhost:3010"
echo "  Studio Web:   http://localhost:3000"
echo "  RSSHub:       http://localhost:1200"
echo ""
echo "Press Ctrl+C to stop the frontend dev server."
echo "To stop all services: $FORGE_DIR/停止FORGE.command"

# 等待 Next.js 就绪后打开浏览器
sleep 3
open http://localhost:8000
open http://localhost:3000

trap "kill $NEXT_PID 2>/dev/null; exit" INT TERM
wait $NEXT_PID
