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

CORS 行为 SHALL 由环境变量 `CORS_ORIGIN` 决定：未设置时 MUST 不启用 CORS；设置时 MUST 仅允许该变量指定的来源。

#### Scenario: 未设置 CORS_ORIGIN

- **WHEN** 服务启动时未设置 `CORS_ORIGIN`
- **THEN** 服务不为任何跨域来源放行（同源反代形态）

#### Scenario: 设置了 CORS_ORIGIN

- **WHEN** 以 `CORS_ORIGIN=https://example.com` 启动服务
- **THEN** 仅 `https://example.com` 来源的跨域请求被放行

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
