#!/usr/bin/env bash
# FORGE 生产部署脚本 — 上线唯一正确姿势
#
# 用法:
#   ./deploy.sh mine              # 只部署 mine
#   ./deploy.sh studio            # 只部署 studio
#   ./deploy.sh mine studio       # 两个都部署
#   ./deploy.sh mine --no-build   # 只 up，不 rebuild（只改 yml 时用）
#
# 禁止直接 docker exec pip install —— 改依赖必须走这里

set -euo pipefail

FORGE_ROOT="/opt/forge"
cd "$FORGE_ROOT"

# 每个 stack 下需要 rebuild 的业务服务（跳过 postgres/redis/nginx/rsshub/autoheal 等官方镜像）
MINE_SERVICES="mine-api mine-scheduler mine-worker mine-tagger mine-ops-worker"
STUDIO_SERVICES="studio-api studio-web"

STACKS=()
NO_BUILD=0
for arg in "$@"; do
    case "$arg" in
        mine|studio) STACKS+=("$arg") ;;
        --no-build)  NO_BUILD=1 ;;
        *) echo "❌ 未知参数: $arg"; exit 1 ;;
    esac
done

if [ ${#STACKS[@]} -eq 0 ]; then
    echo "用法: $0 <mine|studio> [mine|studio] [--no-build]"
    exit 1
fi

echo "=== [1/4] git pull ==="
BRANCH=$(git rev-parse --abbrev-ref HEAD)
echo "当前分支: $BRANCH"
git fetch origin "$BRANCH"
BEFORE=$(git rev-parse HEAD)
git pull --ff-only origin "$BRANCH"
AFTER=$(git rev-parse HEAD)
if [ "$BEFORE" = "$AFTER" ]; then
    echo "→ 代码已是最新 ($AFTER)"
else
    echo "→ $BEFORE → $AFTER"
    git --no-pager log --oneline "$BEFORE..$AFTER"
fi

for STACK in "${STACKS[@]}"; do
    case "$STACK" in
        mine)   SERVICES="$MINE_SERVICES" ;;
        studio) SERVICES="$STUDIO_SERVICES" ;;
    esac

    echo ""
    echo "=== [$STACK 2/4] docker compose build ==="
    cd "$FORGE_ROOT/$STACK"
    if [ $NO_BUILD -eq 0 ]; then
        docker compose build --pull $SERVICES
    else
        echo "(跳过，--no-build)"
    fi

    echo ""
    echo "=== [$STACK 3/4] docker compose up -d ==="
    docker compose up -d $SERVICES

    echo ""
    echo "=== [$STACK 4/4] 健康检查 (等 30 秒) ==="
    sleep 30
    docker compose ps
done

echo ""
echo "✅ 部署完成"
echo "查日志: docker compose -f $FORGE_ROOT/mine/docker-compose.yml logs --tail 30 mine-scheduler"
