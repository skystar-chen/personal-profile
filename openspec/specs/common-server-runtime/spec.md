# common-server-runtime Specification

## Purpose

定义 server 在生产环境的运行时行为契约：环境变量驱动配置、健康检查、统一错误响应与结构化日志，使服务可被反代探活、可被日志采集系统消费、可跨环境部署而不改代码。

## Requirements

### Requirement: 端口由环境变量配置

服务 SHALL 优先从环境变量 `PORT` 读取监听端口；`PORT` 未设置时 MUST 回退为 3001。

#### Scenario: 指定自定义端口启动

- **WHEN** 以环境变量 `PORT=4000` 启动服务
- **THEN** 服务在 4000 端口监听并成功响应请求

#### Scenario: 未设置端口时使用默认值

- **WHEN** 启动服务时未设置 `PORT` 环境变量
- **THEN** 服务在 3001 端口监听并成功响应请求

### Requirement: CORS 按环境变量控制

CORS 行为 SHALL 由环境变量 `CORS_ORIGIN` 决定：未设置时 MUST 不启用 CORS；设置时 MUST 仅允许该变量指定的单一来源携带凭证访问 `/api/*`，响应 MUST 返回与该来源完全一致的 `Access-Control-Allow-Origin` 与 `Access-Control-Allow-Credentials: true`；预检请求 MUST 放行 `Content-Type`、`X-Requested-With` 与 `Range` 请求头。

#### Scenario: 未设置 CORS_ORIGIN

- **WHEN** 服务启动时未设置 `CORS_ORIGIN`
- **THEN** 服务不为任何跨域来源放行，响应不包含 `Access-Control-Allow-Origin` 与 `Access-Control-Allow-Credentials` 头

#### Scenario: 设置了 CORS_ORIGIN

- **WHEN** 以 `CORS_ORIGIN=https://www.skystarchen.cn` 启动服务并收到该来源携带 Cookie 的跨域请求
- **THEN** 响应返回 `Access-Control-Allow-Origin: https://www.skystarchen.cn` 与 `Access-Control-Allow-Credentials: true`
- **AND** 其他来源的跨域请求不被放行

### Requirement: 健康检查端点

服务 SHALL 提供 `GET /api/health` 端点，MUST 返回 HTTP 200 与包含 `status`、`uptime`、`timestamp` 字段的 JSON 响应体，其中 `status` MUST 为 `ok`。

#### Scenario: 请求健康检查

- **WHEN** 客户端发起 `GET /api/health`
- **THEN** 服务返回 HTTP 200，响应体 JSON 包含字段 `status`（值为 `ok`）、`uptime`（数值）、`timestamp`（ISO 时间字符串）

### Requirement: 统一错误响应结构

服务 SHALL 注册全局异常过滤器：HTTP 异常与未知异常 MUST 输出同构 JSON 响应，包含 `statusCode`、`message`、`path`、`timestamp` 字段；未知异常 MUST 记录错误堆栈并返回 500。

#### Scenario: 请求不存在的路径

- **WHEN** 客户端请求不存在的路径（如 `GET /api/not-exist`）
- **THEN** 服务返回 404，响应体 JSON 包含 `statusCode: 404`、`message`、`path`、`timestamp` 字段

#### Scenario: 处理过程中抛出未知异常

- **WHEN** 处理器内部抛出未被捕获的非 HTTP 异常
- **THEN** 服务返回 500，响应体 JSON 结构与上一场景一致，且错误堆栈被写入日志

### Requirement: 请求参数校验管道

服务 SHALL 注册全局 `ValidationPipe`（`whitelist: true`、`transform: true`）：请求负载中出现未在 DTO 声明的属性时 MUST 被剥离，DTO 校验失败时 MUST 返回 400。

#### Scenario: 负载包含未声明属性

- **WHEN** 请求负载携带 DTO 未声明的属性并命中应用了校验装饰器的端点
- **THEN** 该属性被剥离，不进入处理逻辑

#### Scenario: DTO 校验失败

- **WHEN** 请求负载违反 DTO 校验装饰器规则
- **THEN** 服务返回 HTTP 400，响应体遵循统一错误响应结构

### Requirement: 结构化日志

服务 SHALL 使用 pino 输出结构化 JSON 日志：HTTP 请求 MUST 记录方法、路径、状态码与耗时；日志级别 MUST 由环境变量 `LOG_LEVEL` 控制（默认 `info`）。

#### Scenario: 请求产生结构化访问日志

- **WHEN** 客户端发起任意 HTTP 请求
- **THEN** 日志以单行 JSON 输出，包含 `req.method`、`req.url`、`res.statusCode` 与响应耗时字段

#### Scenario: 通过环境变量调整日志级别

- **WHEN** 以 `LOG_LEVEL=warn` 启动服务
- **THEN** info 及以下级别日志不输出，warn 及以上级别正常输出

### Requirement: AI 运行时环境变量

server SHALL 从环境变量读取 DeepSeek 与 Ollama 配置：`DEEPSEEK_API_KEY`、`DEEPSEEK_BASE_URL`（默认 `https://api.deepseek.com`）、`DEEPSEEK_CHAT_MODEL`（默认 `deepseek-flash`）、`DEEPSEEK_FALLBACK_CHAT_MODEL`（默认 `deepseek-chat`，主模型不可用时回退）、`OLLAMA_BASE_URL`（默认 `http://127.0.0.1:11434`）与 `EMBEDDING_MODEL`（默认 `bge-m3`）；未设置 `DEEPSEEK_API_KEY` 时 AI 接口 MUST 返回 HTTP 503 与「AI 服务未配置」，`GET /api/health` 与 `GET /api/profile` MUST 继续返回 HTTP 200。

#### Scenario: 使用默认 AI 配置启动

- **WHEN** 仅设置 `DEEPSEEK_API_KEY` 后启动 server
- **THEN** `DEEPSEEK_BASE_URL` 使用 `https://api.deepseek.com`，`DEEPSEEK_CHAT_MODEL` 使用 `deepseek-flash`
- **AND** `OLLAMA_BASE_URL` 使用 `http://127.0.0.1:11434`，`EMBEDDING_MODEL` 使用 `bge-m3`

#### Scenario: 缺少 DeepSeek 密钥

- **WHEN** 未设置 `DEEPSEEK_API_KEY` 启动 server 并请求 `POST /api/chat/guest/stream`
- **THEN** AI 接口返回 HTTP 503 与「AI 服务未配置」
- **AND** `GET /api/health` 与 `GET /api/profile` 继续返回 HTTP 200

### Requirement: 存储与 Wiki 调度环境变量

server SHALL 从环境变量读取存储与 Wiki 调度配置：`AI_DB_PATH`（默认 `apps/server/data/ai.db`）、`MEDIA_ROOT`（默认 `apps/server/data/media`）、`WIKI_COMPILE_CRON`（默认 `0 3 * * 1`）、`WIKI_COMPILE_ENABLED`（默认 `true`）与 `TZ`（默认 `Asia/Shanghai`）；相对路径 MUST 以 server 包根目录为基准解析；`WIKI_COMPILE_ENABLED=false` 时 MUST NOT 注册 Wiki 定时任务。

#### Scenario: 默认存储与调度配置

- **WHEN** 未设置路径与 Wiki 调度环境变量启动 server
- **THEN** `AI_DB_PATH` 解析为 `apps/server/data/ai.db`，`MEDIA_ROOT` 解析为 `apps/server/data/media`
- **AND** Wiki 定时任务按 `0 3 * * 1` 在 `Asia/Shanghai` 时区注册

#### Scenario: 关闭 Wiki 定时任务

- **WHEN** 以 `WIKI_COMPILE_ENABLED=false` 启动 server
- **THEN** 服务不注册 Wiki 编译定时任务，但 `POST /api/knowledge/wiki/compile` 手动触发仍可执行

### Requirement: 密钥与凭证保护

server MUST NOT 在日志、错误响应或接口返回中输出 `DEEPSEEK_API_KEY`、`OWNER_PASSWORD`、会话 Cookie 原文与会话令牌明文；`DEEPSEEK_API_KEY` MUST 只通过环境变量提供，不得写入源码、数据库、前端构建产物或容器镜像；记录上游请求失败日志时 MUST 对请求头中的认证信息脱敏。

#### Scenario: 日志不输出密钥原文

- **WHEN** 服务启动并处理登录、对话与 DeepSeek 请求
- **THEN** 启动日志与请求日志中不包含 `DEEPSEEK_API_KEY` 与 `OWNER_PASSWORD` 的值
- **AND** 错误响应中不包含 Cookie 原文与会话令牌

#### Scenario: 前端构建产物不含密钥

- **WHEN** 执行 `pnpm --filter @personal-profile/web build` 后检索产物文件
- **THEN** 构建产物中不包含 `DEEPSEEK_API_KEY` 配置值与环境变量原文
