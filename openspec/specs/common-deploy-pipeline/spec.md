# common-deploy-pipeline Specification

## Purpose

持续部署契约：后端在 CI 于 main 分支通过且变更命中后端相关路径时由 GitHub Actions 经 SSH 自动重建部署；前端由 EdgeOne Makers 在 main 收到推送时自动部署，通过 main 分支保护使「CI 全绿」成为推送进入 main（从而触发 EdgeOne 部署）的前置条件。

## Requirements

### Requirement: CI 通过后自动部署

部署工作流 SHALL 在 `CI` 工作流于 `main` 分支成功完成（`conclusion == 'success'`）后触发；CI 失败或被取消时 MUST NOT 执行部署。

#### Scenario: CI 成功后触发部署

- **WHEN** 推送到 `main` 的提交触发 `CI` 工作流且其结论为 `success`
- **THEN** 部署工作流被触发并执行部署 job

#### Scenario: CI 失败不部署

- **WHEN** 推送到 `main` 的提交在 `CI` 工作流中失败
- **THEN** 部署工作流不执行部署

### Requirement: 按后端变更路径门控

部署 job SHALL 仅在本次 CI 的变更命中后端路径范围时执行，路径范围 MUST 为：`apps/server/**`、`packages/shared/**`、`pnpm-lock.yaml`、`package.json`、`pnpm-workspace.yaml`、`.nvmrc`、`.npmrc`、`apps/server/Dockerfile`、`scripts/deploy-server.sh`；仅前端或文档变更 MUST 跳过部署。

#### Scenario: 仅前端变更跳过部署

- **WHEN** 本次提交仅修改 `apps/web/**` 与文档文件且 CI 通过
- **THEN** 部署 job 被跳过，服务器后端容器保持不变

#### Scenario: 后端或共享包变更触发部署

- **WHEN** 本次提交修改 `apps/server/**` 或 `packages/shared/**` 且 CI 通过
- **THEN** 部署 job 执行

#### Scenario: 依赖锁文件变更触发部署

- **WHEN** 本次提交修改 `pnpm-lock.yaml` 或 `package.json` 且 CI 通过
- **THEN** 部署 job 执行

### Requirement: 服务器部署步骤

部署 SHALL 通过系统 `ssh` 连接服务器（`SSH_HOST`、`SSH_USER`、`SSH_PRIVATE_KEY` 来自 GitHub Secrets，私钥不得出现在日志中），在 `/opt/personal-profile` 目录依次执行：将 origin 固定为 `https://gh-proxy.com/https://github.com/skystar-chen/personal-profile.git`、`git pull --ff-only`、`docker build -f apps/server/Dockerfile -t personal-profile-server .`、删除旧容器、以 `personal-profile-net` 网络、`/opt/personal-profile/data:/app/data` 数据卷与 `/opt/personal-profile/apps/server/.env` 环境变量文件启动新容器并监听 `127.0.0.1:3001:3001`。

#### Scenario: 正常部署流程

- **WHEN** 部署 job 执行且服务器可达、`.env` 文件存在
- **THEN** 服务器代码更新到最新 main 提交，镜像重建，旧容器被新容器替换
- **AND** 启动命令为 `docker run -d --name personal-profile-server --restart=always --network personal-profile-net -p 127.0.0.1:3001:3001 -v /opt/personal-profile/data:/app/data --env-file /opt/personal-profile/apps/server/.env personal-profile-server`
- **AND** 宿主机 `/opt/personal-profile/data` 下的 SQLite 文件与媒体文件在容器替换后保留

#### Scenario: git 拉取失败中止部署

- **WHEN** 服务器执行 `git pull --ff-only` 失败
- **THEN** 脚本以非 0 退出码中止，不执行后续 `docker build` 与容器替换

### Requirement: 健康检查与失败处理

部署 SHALL 在启动新容器后轮询 `http://127.0.0.1:3001/api/health` 最多 30 秒（每 2 秒一次），成功返回后输出部署成功；若超时仍失败 MUST 打印新容器最近 50 行日志并以非 0 退出码结束，使部署 job 标记失败。

#### Scenario: 健康检查通过

- **WHEN** 新容器启动后 `/api/health` 返回 HTTP 200
- **THEN** 脚本输出部署成功并以退出码 0 结束

#### Scenario: 健康检查超时失败

- **WHEN** 新容器启动后 30 秒内 `/api/health` 始终未返回 HTTP 200
- **THEN** 脚本打印 `docker logs --tail 50 personal-profile-server` 并以非 0 退出码结束

### Requirement: 旧镜像清理

部署成功后 SHALL 执行 `docker image prune -f` 清理虚悬镜像，避免服务器系统盘被历史镜像占满。

#### Scenario: 部署后清理虚悬镜像

- **WHEN** 健康检查通过且部署成功
- **THEN** 执行 `docker image prune -f` 并输出清理结果

### Requirement: main 分支保护（前端部署门控）

仓库 SHALL 提供 `scripts/setup-branch-protection.sh` 用于为 `main` 配置分支保护：禁止直接推送到 `main`、要求所有变更通过 Pull Request 合并、要求状态检查 `Lint & Format (repo-wide)` 与 `Web (typecheck / stylelint / build)` 与 `Server (typecheck / build / smoke)` 全部通过、要求分支为最新、禁止强推与删除分支。配置生效后，提交进入 `main` 之前 CI 必须全绿，EdgeOne Makers 仅在 PR 合并推送至 `main` 后才触发前端部署。

#### Scenario: CI 未通过无法合并

- **WHEN** Pull Request 的 CI 状态检查尚未完成或任一检查失败
- **THEN** GitHub 禁止该 PR 合并到 `main`，`main` 不会收到新提交，EdgeOne Makers 不触发部署

#### Scenario: CI 全绿后合并触发部署

- **WHEN** Pull Request 的三个必需状态检查全部通过且 PR 被合并到 `main`
- **THEN** 合并提交推送到 `main`，EdgeOne Makers 触发前端构建部署；后端部署 job 在 CI 于该合并提交成功后按路径门控决定是否执行

#### Scenario: 直接推送 main 被拒绝

- **WHEN** 本地直接向 `main` 执行 `git push`
- **THEN** GitHub 拒绝推送并提示需要通过 Pull Request 合并

#### Scenario: 分支保护脚本可重复执行

- **WHEN** 重复执行 `scripts/setup-branch-protection.sh`
- **THEN** 脚本以幂等方式更新 `main` 分支保护配置并成功退出

### Requirement: 分支保护配置脚本

`scripts/setup-branch-protection.sh` SHALL 通过 `gh api --method PUT repos/<owner>/<repo>/branches/main/protection` 提交分支保护配置，必需状态检查名称 MUST 与 `.github/workflows/ci.yml` 中三个 job 的 `name` 字段一致：`Lint & Format (repo-wide)`、`Web (typecheck / stylelint / build)`、`Server (typecheck / build / smoke)`；脚本 MUST 在未登录 `gh` 时给出明确错误提示并以非 0 退出。

#### Scenario: 未登录 gh 时给出提示

- **WHEN** 本机 `gh` 未登录且执行 `scripts/setup-branch-protection.sh`
- **THEN** 脚本输出未登录提示并以非 0 退出，不发送任何 API 请求

#### Scenario: 配置成功后输出结果

- **WHEN** 本机 `gh` 已登录且有仓库管理员权限
- **THEN** 脚本成功更新 `main` 分支保护并输出配置成功信息

### Requirement: 部署前置准备

部署脚本 SHALL 在 `git pull --ff-only` 之后、`docker build` 之前校验 `/opt/personal-profile/apps/server/.env` 存在，缺失时 MUST 输出缺失提示并以非 0 退出码中止且不替换现有容器；脚本 SHALL 创建 `/opt/personal-profile/data` 与 `/opt/personal-profile/data/media` 目录；脚本 SHALL 确保 Docker 网络 `personal-profile-net` 存在并启动或保持运行 `personal-profile-ollama` 容器；若 Ollama 中尚未存在 `bge-m3` 模型，脚本 SHALL 输出告警日志但不中止部署。

#### Scenario: 环境变量文件缺失中止部署

- **WHEN** 服务器不存在 `/opt/personal-profile/apps/server/.env`
- **THEN** 部署脚本输出缺失提示并以非 0 退出码中止，不执行 `docker build` 且不替换现有容器

#### Scenario: 首次部署准备数据目录与 Ollama 容器

- **WHEN** 服务器首次执行部署脚本且 Docker 网络与 Ollama 容器尚未创建
- **THEN** 脚本创建 `/opt/personal-profile/data` 与 `/opt/personal-profile/data/media` 目录
- **AND** 创建 `personal-profile-net` 网络并启动 `personal-profile-ollama` 容器

#### Scenario: Embedding 模型未拉取时继续部署

- **WHEN** `personal-profile-ollama` 容器中不存在 `bge-m3` 模型
- **THEN** 部署脚本输出告警日志并继续构建与启动后端容器
- **AND** `GET /api/health` 仍返回 HTTP 200，Embedding 任务留在队列待重试

### Requirement: Ollama 依赖容器

服务器部署 SHALL 运行 Ollama 容器 `personal-profile-ollama`：镜像为 `ollama/ollama`，挂载宿主机数据卷到 `/root/.ollama` 以持久化模型，仅加入 `personal-profile-net` 网络，MUST NOT 向公网映射 11434 端口；后端容器 MUST 通过 `OLLAMA_BASE_URL=http://personal-profile-ollama:11434` 访问 Ollama，并在首次使用前通过 `docker exec personal-profile-ollama ollama pull bge-m3` 拉取 `bge-m3` 模型。

#### Scenario: Ollama 仅内网可达

- **WHEN** 部署完成后检查运行中的 `personal-profile-ollama` 容器
- **THEN** 容器已加入 `personal-profile-net` 网络且未发布 11434 端口到宿主机公网地址
- **AND** `personal-profile-server` 容器可通过 `http://personal-profile-ollama:11434` 访问 Ollama

#### Scenario: 首次拉取 Embedding 模型

- **WHEN** 运维人员在服务器执行 `docker exec personal-profile-ollama ollama pull bge-m3`
- **THEN** 模型下载到 Ollama 数据卷，后续 Embedding 任务与 Wiki 编译可正常调用 `bge-m3`

### Requirement: Nginx SSE 与上传代理配置

Nginx 反向代理 `api.skystarchen.cn` MUST 为 `/api/chat/guest/stream` 与 `/api/chat/owner/stream` 设置 `proxy_buffering off`、`proxy_cache off`、`proxy_http_version 1.1`、`proxy_read_timeout 300s` 与 `proxy_send_timeout 300s`；Nginx MUST 设置 `client_max_body_size 110m` 以允许 100MB 单文件上传；Nginx MUST 透传 `Cookie`、`Set-Cookie`、`Origin`、`X-Requested-With`、`Range` 请求头与 `Content-Range` 响应头。

#### Scenario: SSE 通过 Nginx 不被缓冲

- **WHEN** 客户端经 `https://api.skystarchen.cn/api/chat/guest/stream` 发起流式对话
- **THEN** Nginx 配置包含 `proxy_buffering off` 与不少于 300 秒的读超时，客户端逐段收到 `delta` 事件

#### Scenario: 100MB 文件经 Nginx 上传

- **WHEN** 本人经 `https://api.skystarchen.cn/api/media/upload` 上传 100MB 文件
- **THEN** Nginx 的 `client_max_body_size` 为 110m，请求被转发到后端而不是返回 413

### Requirement: 部署文档更新

README MUST 记录 AI 运行时 `.env` 字段清单、首次拉取 `bge-m3` 的命令、宿主机数据目录 `/opt/personal-profile/data` 的备份说明、`https://api.skystarchen.cn` 的 Nginx SSE 与上传配置片段、`CORS_ORIGIN=https://www.skystarchen.cn` 配置要求与前端生产直连 API 域名说明。

#### Scenario: 新部署可按文档完成配置

- **WHEN** 运维人员按 README 的部署章节配置 `.env`、Nginx 与 Ollama
- **THEN** 文档逐项列出环境变量名称、数据目录路径、拉取模型命令与 Nginx 指令
- **AND** 部署后 `https://www.skystarchen.cn` 可完成本人登录与流式对话
