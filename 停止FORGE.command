#!/usr/bin/env bash
set -euo pipefail

FORGE_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "=== Stopping Next.js dev server ==="
NEXT_PID=$(lsof -ti :3000 2>/dev/null || true)
if [ -n "$NEXT_PID" ]; then
  kill "$NEXT_PID" 2>/dev/null || true
  echo "  Killed PID $NEXT_PID"
else
  echo "  Not running"
fi

echo ""
echo "=== Stopping FORGE Studio ==="
docker compose -f "$FORGE_DIR/studio/docker-compose.yml" down

echo ""
echo "=== Stopping FORGE Mine ==="
docker compose -f "$FORGE_DIR/mine/docker-compose.yml" down

echo ""
echo "=== FORGE stopped ==="
