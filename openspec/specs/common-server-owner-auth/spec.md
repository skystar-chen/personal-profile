# common-server-owner-auth Specification

## Purpose

定义个人网站唯一本人账号的认证与会话契约：启动时从环境变量安全初始化账号，使用 scrypt 哈希校验密码，通过 HttpOnly Cookie 维持可撤销会话，并对本人写接口执行登录限流、来源校验与权限守卫。

## Requirements

### Requirement: 单一本人账号初始化

server SHALL 在启动时读取环境变量 `OWNER_USERNAME`、`OWNER_PASSWORD` 与可选的 `OWNER_DISPLAY_NAME`，在 `owner_account` 表不存在 `sky-star` 账号时写入唯一本人账号；密码 MUST 仅以 scrypt 随机盐哈希存储，不得出现明文；重启 MUST NOT 覆盖已有账号或产生重复账号；`OWNER_USERNAME` 或 `OWNER_PASSWORD` 缺失时 MUST NOT 写入默认账号并输出告警日志。

#### Scenario: 首次启动写入唯一账号

- **WHEN** 数据库为空且环境变量提供 `OWNER_USERNAME=sky-star` 与 `OWNER_PASSWORD`
- **THEN** 启动后 `owner_account` 表存在且仅存在一条用户名为 `sky-star` 的记录
- **AND** 记录的 `password_hash` 为 scrypt 哈希格式，不包含明文密码

#### Scenario: 重启不重复写入

- **WHEN** 已存在 `sky-star` 账号时再次启动 server
- **THEN** `owner_account` 表记录数量保持不变，已有 `password_hash` 不被覆盖

#### Scenario: 缺少初始账号环境变量

- **WHEN** 首次启动时未设置 `OWNER_USERNAME` 或 `OWNER_PASSWORD`
- **THEN** server 正常启动并输出告警日志，`owner_account` 表不写入默认账号
- **AND** 登录接口对该账号返回 401「账号或密码错误」

### Requirement: 密码哈希与校验

server SHALL 使用 Node.js `crypto.scrypt` 对密码加随机盐哈希，派生密钥长度 MUST 为 64 字节；校验时 SHALL 使用 `crypto.timingSafeEqual` 比较；密码、哈希与盐 MUST NOT 写入日志或接口响应；用户名不存在与密码错误 MUST 返回完全一致的 401 错误，错误文案为「账号或密码错误」。

#### Scenario: 正确密码校验通过

- **WHEN** 登录请求的用户名为 `sky-star` 且密码与初始化时的密码一致
- **THEN** 密码校验通过并进入会话签发流程

#### Scenario: 错误密码与不存在用户返回一致错误

- **WHEN** 登录请求使用错误密码，或使用不存在的用户名
- **THEN** 两次请求均返回 HTTP 401 且错误响应 `message` 为「账号或密码错误」

### Requirement: 登录接口与 Cookie 会话签发

`POST /api/auth/login` SHALL 接收 `{ username, password }` 并校验登录；成功时返回 HTTP 200 与 `{ account: { id, username, displayName } }`，同时通过 `Set-Cookie` 签发名为 `pp_session` 的会话 Cookie；Cookie MUST 带 `HttpOnly`、`Path=/`、`SameSite=Lax`，生产环境 MUST 带 `Secure`，有效期 MUST 为 7 天；响应体 MUST NOT 包含会话令牌明文。

#### Scenario: 登录成功签发 Cookie

- **WHEN** 客户端提交正确账号与密码
- **THEN** 返回 HTTP 200 与包含 `id`、`username`、`displayName` 的 `account` 对象
- **AND** 响应头 `Set-Cookie` 包含 `pp_session`、`HttpOnly`、`Path=/`、`SameSite=Lax` 与 7 天 `Max-Age`

#### Scenario: 登录参数缺失

- **WHEN** 登录请求缺少 `username` 或 `password`
- **THEN** 返回 HTTP 400 与统一错误响应结构，响应体不包含字段级敏感信息

### Requirement: 服务端会话与退出登录

会话令牌 SHALL 为不少于 32 字节的随机值，数据库 `auth_session` 表 MUST 只保存令牌的 SHA-256 哈希、账号 ID、过期时间与撤销时间；`GET /api/auth/me` SHALL 返回 `{ authenticated: boolean, account: object | null }`；`POST /api/auth/logout` SHALL 将当前会话标记为已撤销并清除 `pp_session` Cookie；已撤销、已过期或缺失的会话 MUST 被视为未登录。

#### Scenario: 查询当前登录态

- **WHEN** 客户端携带有效 `pp_session` Cookie 请求 `GET /api/auth/me`
- **THEN** 返回 200 与 `{ authenticated: true, account: { id, username, displayName } }`
- **AND** 数据库 `auth_session` 表中不存在令牌明文

#### Scenario: 退出登录撤销会话

- **WHEN** 已登录本人调用 `POST /api/auth/logout`
- **THEN** 当前会话的 `revoked_at` 被写入时间戳，响应清除 `pp_session` Cookie
- **AND** 再次携带旧 Cookie 请求 `GET /api/auth/me` 返回 `{ authenticated: false, account: null }`

### Requirement: 登录失败限流

server SHALL 对 `POST /api/auth/login` 按客户端 IP 与用户名组合执行失败限流：15 分钟内连续失败 5 次后 MUST 返回 HTTP 429 与文案「登录尝试过于频繁，请稍后再试」，锁定期为 15 分钟；登录成功 SHALL 清除该 IP 与用户名组合的失败计数。

#### Scenario: 连续失败触发限流

- **WHEN** 同一 IP 使用同一用户名在 15 分钟内连续提交 5 次错误密码
- **THEN** 第 6 次登录请求返回 HTTP 429 与「登录尝试过于频繁，请稍后再试」

#### Scenario: 登录成功重置计数

- **WHEN** 同一 IP 与用户名在 4 次失败后登录成功
- **THEN** 该组合的失败计数清零，后续重新从 0 开始计数

### Requirement: 本人接口权限守卫

需要本人身份的服务端接口 MUST 校验 `pp_session` 会话有效性，覆盖 `POST /api/chat/owner/stream`、`GET /api/chat/conversations`、`GET /api/chat/conversations/:id/messages`、`POST /api/media/upload`、`GET /api/media/:id` 与 `POST /api/knowledge/wiki/compile`；缺失、过期或已撤销会话 MUST 返回 HTTP 401 与统一错误响应；游客接口 MUST NOT 因携带无效 Cookie 而暴露本人数据。

#### Scenario: 未登录访问本人接口

- **WHEN** 客户端不携带 `pp_session` 请求 `GET /api/chat/conversations`
- **THEN** 返回 HTTP 401，响应体遵循统一错误结构

#### Scenario: 游客接口不读取本人数据

- **WHEN** 未登录客户端请求 `POST /api/chat/guest/stream`
- **THEN** 处理链路不读取本人会话、本人媒体与 `visibility=owner` 知识记录

### Requirement: 写操作来源校验

登录、退出、本人对话、媒体上传与 Wiki 手动编译接口 MUST 校验请求头 `X-Requested-With: XMLHttpRequest`；缺失或值不匹配 MUST 返回 HTTP 403 与统一错误响应；生产环境 CORS 配置 MUST 仅允许 `CORS_ORIGIN` 指定来源携带凭证访问。

#### Scenario: 缺少来源校验头

- **WHEN** 客户端调用 `POST /api/media/upload` 且未携带 `X-Requested-With` 请求头
- **THEN** 返回 HTTP 403，响应体遵循统一错误结构，不上传文件

#### Scenario: 携带校验头通过

- **WHEN** 已登录本人调用 `POST /api/chat/owner/stream` 并携带 `X-Requested-With: XMLHttpRequest`
- **THEN** 来源校验通过并进入对话处理流程
