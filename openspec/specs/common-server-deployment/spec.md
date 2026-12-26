# common-server-deployment Specification

## Purpose

定义 server 的容器化部署契约：多阶段构建产出的镜像仅含生产依赖，镜像内进程直接可运行，不依赖源码、构建工具或 devDependencies。

## Requirements

### Requirement: 容器镜像仅含生产依赖

项目 SHALL 提供多阶段 Dockerfile：构建阶段完成依赖安装与编译，运行阶段 MUST 仅包含 server 编译产物、其生产依赖（含 workspace 包 shared 的编译产物与 sqlite-vec 原生扩展）与启动所需静态文件；源码、devDependencies、`.env` 文件、初始账号密码与 `data/` 数据目录 MUST NOT 出现在运行阶段镜像中。

#### Scenario: 构建镜像并运行

- **WHEN** 在仓库根执行 `docker build -f apps/server/Dockerfile .` 构建镜像并以环境变量与数据卷参数运行容器
- **THEN** 容器内服务进程启动，`GET /api/health` 返回 HTTP 200

#### Scenario: 验证运行阶段无构建依赖

- **WHEN** 检查运行阶段镜像内容
- **THEN** 不存在 TypeScript 编译器与 devDependencies 包，存在 `@personal-profile/shared` 的编译产物与 sqlite-vec 原生扩展
- **AND** 镜像中不存在 `.env` 文件与 `data/` 目录

### Requirement: 独立产物导出命令

项目 SHALL 支持通过 `pnpm deploy --prod` 将 server 及其生产依赖导出为自包含目录，导出目录 MUST 能脱离 workspace 直接以 `node dist/main.js` 启动。

#### Scenario: 本地导出独立产物

- **WHEN** 在仓库根执行 pnpm deploy 导出命令
- **THEN** 生成的导出目录内包含 server 编译产物、shared 编译产物与精简后的 node_modules，且在该目录内以 `node dist/main.js` 启动后 `/api/health` 返回 HTTP 200

### Requirement: 数据卷持久化

运行时容器 SHALL 通过挂载卷把 `/app/data` 映射到宿主机持久化目录，使 `profile.db`、`ai.db` 与 `media/` 在容器重建后保留；容器进程 MUST 对挂载目录具备读写权限；`/app/data` 下的数据库与媒体目录 MUST 在首次启动时自动创建，镜像内 MUST NOT 预置数据文件。

#### Scenario: 容器重建后数据保留

- **WHEN** 容器运行期间写入 `ai.db` 与媒体文件后删除并重新创建容器，且继续挂载同一宿主机数据目录
- **THEN** 重建容器内仍可查询到原有会话、知识库记录并读取原有媒体文件

#### Scenario: 首次启动自动创建数据目录

- **WHEN** 以空宿主机目录挂载 `/app/data` 启动容器
- **THEN** 容器启动后在 `/app/data` 下生成 `profile.db`、`ai.db` 与 `media/` 目录，`GET /api/health` 返回 HTTP 200

### Requirement: 运行时环境变量注入与密钥隔离

AI 与认证环境变量（`DEEPSEEK_API_KEY`、`DEEPSEEK_BASE_URL`、`DEEPSEEK_CHAT_MODEL`、`OWNER_USERNAME`、`OWNER_PASSWORD`、`OWNER_DISPLAY_NAME`、`CORS_ORIGIN`、`OLLAMA_BASE_URL`、`EMBEDDING_MODEL`、`AI_DB_PATH`、`MEDIA_ROOT`、`WIKI_COMPILE_CRON`、`WIKI_COMPILE_ENABLED`、`TZ`）MUST 通过 `--env-file` 或容器编排在运行时注入，MUST NOT 写入 Dockerfile `ENV` 或镜像层；仓库根 MUST 提供 `.dockerignore` 排除 `.env`、`apps/server/.env`、`apps/server/data` 与 `node_modules`；缺少 AI 环境变量时容器 MUST 正常启动并响应 `/api/health`。

#### Scenario: 密钥不进入镜像

- **WHEN** 构建镜像前仓库根存在被忽略的 `.env` 文件并在 `apps/server/.env` 配置密钥
- **THEN** 构建上下文不上传 `.env` 文件，运行阶段镜像中不存在密钥文件与明文密钥

#### Scenario: 缺少 AI 环境变量仍可启动

- **WHEN** 以空 AI 环境变量运行容器
- **THEN** 容器进程正常启动，`GET /api/health` 返回 HTTP 200
