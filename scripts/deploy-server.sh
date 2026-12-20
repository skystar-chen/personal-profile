#!/usr/bin/env bash
# 后端部署脚本：在轻量应用服务器上执行（由 GitHub Actions 通过 ssh 'bash -s' 喂入，也可在服务器上手动执行）。
#
# 流程：固定 origin（gh-proxy）→ 拉取 main → 构建镜像 → 替换容器 → 轮询 /api/health → 清理虚悬镜像。
# 失败时立即中止（set -euo pipefail）；健康检查超时会打印容器日志便于排查。

set -euo pipefail

REPO_DIR="/opt/personal-profile"
ORIGIN_URL="https://gh-proxy.com/https://github.com/skystar-chen/personal-profile.git"
IMAGE_NAME="personal-profile-server"
CONTAINER_NAME="personal-profile-server"
HEALTH_URL="http://127.0.0.1:3001/api/health"
HEALTH_RETRIES=15
HEALTH_INTERVAL=2

if [ ! -d "$REPO_DIR/.git" ]; then
  echo "[deploy] 目录 $REPO_DIR 不存在或不是 git 仓库，请先在服务器上 clone 项目" >&2
  exit 1
fi

cd "$REPO_DIR"

echo "[deploy] 固定 origin 为 gh-proxy 地址"
git remote set-url origin "$ORIGIN_URL"

echo "[deploy] 拉取最新代码"
git pull --ff-only

echo "[deploy] 构建镜像 $IMAGE_NAME"
docker build -f apps/server/Dockerfile -t "$IMAGE_NAME" .

echo "[deploy] 替换容器 $CONTAINER_NAME"
docker rm -f "$CONTAINER_NAME" || true
docker run -d \
  --name "$CONTAINER_NAME" \
  --restart=always \
  -p 127.0.0.1:3001:3001 \
  "$IMAGE_NAME"

echo "[deploy] 等待健康检查通过（最多 $((HEALTH_RETRIES * HEALTH_INTERVAL)) 秒）"
HEALTHY=""
for _ in $(seq 1 "$HEALTH_RETRIES"); do
  if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
    HEALTHY=1
    break
  fi
  sleep "$HEALTH_INTERVAL"
done

if [ -z "$HEALTHY" ]; then
  echo "[deploy] 健康检查失败，最近容器日志：" >&2
  docker logs --tail 50 "$CONTAINER_NAME" >&2 || true
  exit 1
fi

echo "[deploy] 部署成功，清理虚悬镜像"
docker image prune -f

echo "[deploy] 完成"
