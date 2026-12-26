#!/usr/bin/env bash
# 后端部署脚本：在轻量应用服务器上执行（由 GitHub Actions 通过 ssh 'bash -s' 喂入，也可在服务器上手动执行）。
#
# 流程：固定 origin（gh-proxy）→ 拉取 main → 校验 .env → 准备数据目录与 Ollama 容器 → 构建镜像
#       → 替换容器（挂载数据卷与 env-file）→ 轮询 /api/health → 清理虚悬镜像。
# 失败时立即中止（set -euo pipefail）；健康检查超时会打印容器日志便于排查。

set -euo pipefail

REPO_DIR="/opt/personal-profile"
ORIGIN_URL="https://gh-proxy.com/https://github.com/skystar-chen/personal-profile.git"
IMAGE_NAME="personal-profile-server"
CONTAINER_NAME="personal-profile-server"
NETWORK_NAME="personal-profile-net"
OLLAMA_CONTAINER="personal-profile-ollama"
OLLAMA_VOLUME="personal-profile-ollama-data"
ENV_FILE="$REPO_DIR/apps/server/.env"
DATA_DIR="$REPO_DIR/data"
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

if [ ! -f "$ENV_FILE" ]; then
  echo "[deploy] 缺少环境变量文件 $ENV_FILE，请先按 README 配置后重试" >&2
  exit 1
fi

echo "[deploy] 准备数据目录（SQLite 与媒体持久化）"
mkdir -p "$DATA_DIR" "$DATA_DIR/media"

if ! docker network inspect "$NETWORK_NAME" >/dev/null 2>&1; then
  echo "[deploy] 创建 Docker 网络 $NETWORK_NAME"
  docker network create "$NETWORK_NAME" >/dev/null
fi

if ! docker ps -a --format '{{.Names}}' | grep -qx "$OLLAMA_CONTAINER"; then
  echo "[deploy] 启动 Ollama 容器 $OLLAMA_CONTAINER"
  docker run -d \
    --name "$OLLAMA_CONTAINER" \
    --restart=always \
    --network "$NETWORK_NAME" \
    -e OLLAMA_MAX_LOADED_MODELS=1 \
    -e OLLAMA_NUM_PARALLEL=1 \
    -v "$OLLAMA_VOLUME:/root/.ollama" \
    ollama/ollama >/dev/null
elif ! docker ps --format '{{.Names}}' | grep -qx "$OLLAMA_CONTAINER"; then
  docker start "$OLLAMA_CONTAINER" >/dev/null
fi

if ! docker exec "$OLLAMA_CONTAINER" ollama list 2>/dev/null | grep -q 'bge-m3'; then
  echo "[deploy] 警告：Ollama 中尚未检测到 bge-m3 模型，Embedding 任务会进入重试队列；请执行：docker exec $OLLAMA_CONTAINER ollama pull bge-m3" >&2
fi

echo "[deploy] 构建镜像 $IMAGE_NAME"
docker build -f apps/server/Dockerfile -t "$IMAGE_NAME" .

echo "[deploy] 替换容器 $CONTAINER_NAME"
docker rm -f "$CONTAINER_NAME" || true
docker run -d \
  --name "$CONTAINER_NAME" \
  --restart=always \
  --network "$NETWORK_NAME" \
  -p 127.0.0.1:3001:3001 \
  -v "$DATA_DIR:/app/data" \
  --env-file "$ENV_FILE" \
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
