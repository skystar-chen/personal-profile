# common-ai-memory-visibility Specification

## Purpose

让本人通过对话把已录入的长期记忆设置为公开时产生真实的数据库可见性变更，并保证游客既能检索到对应公开切片，也能读取公开媒体文件与识别 AI 回答中的媒体访问地址。

## Requirements

### Requirement: 本人模式提供 publish_memory 工具

系统 SHALL 仅在本人登录的对话请求中向模型提供名为 `publish_memory` 的工具定义；游客对话 MUST NOT 携带该工具定义，且 MUST NOT 因游客请求执行任何可见性变更。

#### Scenario: 本人对话携带 publish_memory

- **GIVEN** 本人已登录且 Web 联网搜索关闭
- **WHEN** 本人发送一条对话消息
- **THEN** 服务端调用模型时携带 `publish_memory` 工具定义，且不携带 `web_search` 与 `fetch_url` 工具定义

#### Scenario: 游客对话不携带 publish_memory

- **GIVEN** 访客未登录且请求通过游客范围门禁
- **WHEN** 访客发送一条对话消息
- **THEN** 服务端调用模型时不携带任何工具定义，且不执行 `publish_memory` 的匹配与写入逻辑

#### Scenario: 工具名与参数契约

- **GIVEN** 模型请求调用 `publish_memory`
- **WHEN** 服务端校验工具调用
- **THEN** 工具定义参数包含必填字符串字段 `query`，工具执行只接受合法 JSON 对象且 `query` 去除首尾空白后长度为 1 至 100 字符

### Requirement: publish_memory 关键词匹配与边界

`publish_memory` SHALL 把 `query` 按空白拆分为 1 至 5 个关键词，每个关键词长度为 1 至 30 字符；系统 MUST 以每个关键词均命中来源标题、原始文本、抽取文本或关联媒体原始文件名之一作为匹配条件；匹配前 MUST 排除 `source_type='profile'` 的来源；最多返回 10 条候选来源。参数非法 MUST 返回错误码 `invalid_arguments`；匹配 0 条 MUST 返回错误码 `not_found`；匹配超过 10 条 MUST 返回错误码 `too_many_matches` 且 MUST NOT 修改任何表记录；匹配 1 至 10 条 MUST 执行公开级联并返回成功结果。

#### Scenario: 非法参数不写库

- **GIVEN** 模型传入空 `query`、超过 100 字符的 `query`、超过 5 个关键词、单个关键词超过 30 字符或不是合法 JSON 的参数
- **WHEN** 服务端执行 `publish_memory`
- **THEN** 服务端返回 `ok=false` 与 `code=invalid_arguments`，且 `memory_source`、`knowledge_chunk`、`vec_chunks`、`graph_edge`、`graph_node`、`media_asset` 的记录不发生变化

#### Scenario: 无匹配来源

- **GIVEN** 不存在标题、原始文本、抽取文本或关联媒体文件名命中全部关键词的非简历来源
- **WHEN** 服务端执行 `publish_memory`
- **THEN** 服务端返回 `ok=false` 与 `code=not_found`，且不修改任何表记录

#### Scenario: 匹配超过上限

- **GIVEN** 匹配全部关键词的非简历来源数量为 11 条或更多
- **WHEN** 服务端执行 `publish_memory`
- **THEN** 服务端返回 `ok=false` 与 `code=too_many_matches`，结果包含匹配数量，且不修改任何表记录

#### Scenario: 按附件文件名与说明文本匹配

- **GIVEN** 本人上传过一张原始文件名为 `avatar.jpg`、录入说明为「我经常用的头像照片」的图片，且对应 `memory_source.source_ref_id` 为该 `media_asset.id`
- **WHEN** 模型以 `query=头像照片` 调用 `publish_memory`
- **THEN** 该图片来源被匹配并纳入公开级联

### Requirement: 公开级联更新原子执行

`publish_memory` 匹配成功后 SHALL 在单个数据库事务内对每条匹配来源执行：`memory_source.visibility` 更新为 `public`、`wiki_dirty` 更新为 `1`、审计更新人与更新时间刷新；对应 `knowledge_chunk.visibility` 更新为 `public`；删除对应 `vec_chunks` 记录并在不存在同来源运行中或待处理 `embed` 任务时创建一条 `next_run_at` 为当前时间的 `embed` 入库任务；对应 `graph_edge.visibility` 更新为 `public` 并按公开边重算受影响 `graph_node.visibility`；来源类型属于 `image`、`audio`、`video`、`file` 且 `source_ref_id` 命中 `media_asset.id` 时把该媒体 `visibility` 更新为 `public`。任一语句失败 MUST 回滚整个事务并返回 `ok=false` 与 `code=update_failed`。

#### Scenario: 图片来源全部关联数据标记公开

- **GIVEN** 一条图片来源 `visibility='owner'`，存在 2 个 `visibility='owner'` 切片、2 条对应向量记录、1 条 `visibility='owner'` 图谱边及端点节点，关联媒体 `visibility='owner'`
- **WHEN** 服务端执行匹配到该来源的 `publish_memory`
- **THEN** 该来源 `visibility` 为 `public` 且 `wiki_dirty=1`，2 个切片 `visibility` 为 `public`，2 条向量记录被删除且新增 1 条 `embed` 入库任务，图谱边 `visibility` 为 `public`，端点节点 `visibility` 为 `public`，媒体 `visibility` 为 `public`

#### Scenario: 节点仍被其他非公开边引用时保持最小可见范围

- **GIVEN** 图谱节点 A 同时连接一条归属待公开切片的边与一条归属其它 `owner` 切片的边
- **WHEN** 服务端公开前一条边对应的来源
- **THEN** 归属待公开切片的边 `visibility` 为 `public`，归属其它 `owner` 切片的边保持 `owner`，节点 A `visibility` 为 `public`

#### Scenario: 已有待处理 embed 任务不重复创建

- **GIVEN** 待公开来源已存在 `type='embed'` 且状态为 `pending` 或 `running` 的入库任务
- **WHEN** 服务端执行公开级联
- **THEN** 系统不新增第二条 `embed` 任务，既有任务保持不变

#### Scenario: 事务失败整体回滚

- **GIVEN** 公开级联执行到图谱更新语句时抛出数据库错误
- **WHEN** 服务端执行 `publish_memory`
- **THEN** 服务端返回 `ok=false` 与 `code=update_failed`，来源、切片、向量、图谱、媒体与入库任务均保持执行前状态

### Requirement: 工具结果回传与提示词约束

`publish_memory` 成功时 SHALL 返回 JSON 文本结果 `{ "ok": true, "data": { "publishedCount": number, "mediaCount": number, "sources": [{ "title": string, "sourceType": string, "mediaPath": string | null }] } }`；失败时 SHALL 返回 `{ "ok": false, "error": { "code": string, "message": string } }`。本人系统提示词 MUST 要求模型仅在本人明确要求公开时调用 `publish_memory`，工具成功后才可声称已公开，本人要求仅自己可见时如实说明暂不支持，工具失败时如实说明未完成。工具执行进度 SHALL 通过 SSE `tool` 事件发送，`name` 为 `publish_memory`，`detail` 为 `query` 前 80 字符。

#### Scenario: 工具成功后回复依据真实结果

- **GIVEN** 模型调用 `publish_memory` 且工具返回 `ok=true`
- **WHEN** 模型生成最终答复
- **THEN** 工具结果经 `role='tool'` 消息回传，最终答复写入助手消息，工具调用与结果不写入 `chat_message` 与 `memory_source`

#### Scenario: 工具失败不伪造成功

- **GIVEN** 模型调用 `publish_memory` 且工具返回 `ok=false` 与 `code=not_found`
- **WHEN** 服务端发送 SSE 工具事件
- **THEN** `tool` 事件 `status` 为 `error`，模型收到包含错误码的工具结果后继续完成回复

#### Scenario: SSE 进度说明截断

- **GIVEN** 模型以长度 100 字符的 `query` 调用 `publish_memory`
- **WHEN** 服务端执行工具并发送 SSE
- **THEN** 工具开始与结束事件的 `detail` 为 `query` 的前 80 字符

### Requirement: 游客读取公开媒体

`GET /api/media/:id` SHALL 使用可选本人鉴权：请求携带有效本人会话时解析当前本人身份，未携带或会话无效时按游客处理。媒体记录 `visibility='public'` 时 MUST 允许游客读取并返回完整文件流；媒体记录 `visibility='owner'` 时未登录请求 MUST 返回 HTTP 401；媒体记录 `visibility='owner'` 且请求已登录但不是所属本人时 MUST 返回 HTTP 404；所属本人读取自身 `owner` 媒体 MUST 成功；媒体不存在 MUST 返回 HTTP 404。读取成功时 MUST 保持 `Content-Type`、`Accept-Ranges: bytes`、`Content-Disposition`、`Range` 206 与非法范围 416 的既有行为。

#### Scenario: 未登录读取公开图片

- **GIVEN** 媒体记录 `visibility='public'` 且磁盘文件存在
- **WHEN** 未登录客户端请求 `GET /api/media/<id>`
- **THEN** 返回 HTTP 200 与完整文件流，响应头 `Content-Type` 与媒体 MIME 一致

#### Scenario: 未登录读取仅本人媒体

- **GIVEN** 媒体记录 `visibility='owner'`
- **WHEN** 未登录客户端请求 `GET /api/media/<id>`
- **THEN** 返回 HTTP 401，不读取文件流

#### Scenario: 其他账号读取仅本人媒体

- **GIVEN** 媒体记录 `visibility='owner'` 且所属账号为 A
- **WHEN** 已登录账号 B 请求 `GET /api/media/<id>`
- **THEN** 返回 HTTP 404

#### Scenario: 所属本人读取自身媒体

- **GIVEN** 媒体记录 `visibility='owner'` 且所属账号为 A
- **WHEN** 已登录账号 A 请求 `GET /api/media/<id>` 并携带 `Range: bytes=0-9`
- **THEN** 返回 HTTP 206，`Content-Range` 与 `Content-Length` 对应请求区间

### Requirement: 媒体证据携带访问地址

`IngestWorkerService` 为 `source_type` 属于 `image`、`audio`、`video`、`file` 且 `source_ref_id` 命中 `media_asset` 的来源生成切片内容时 SHALL 在 `[媒体元数据]` 行追加 `访问地址：/api/media/<mediaId>`。本人系统提示词与游客系统提示词 MUST 说明证据中的 `/api/media/` 地址是公开媒体访问地址，允许在回答中使用 Markdown 链接或 Markdown 图片语法引用，禁止编造其他媒体地址。

#### Scenario: 图片切片包含访问地址

- **GIVEN** 一条图片来源的 `source_ref_id` 为 `media-1` 且对应 `media_asset` 记录存在
- **WHEN** 入库工作线程完成该来源的分片
- **THEN** 切片正文包含 `[媒体元数据]` 且包含 `访问地址：/api/media/media-1`

#### Scenario: 游客提示词包含媒体地址约定

- **GIVEN** 游客对话组装系统提示词
- **WHEN** 检查游客系统提示词内容
- **THEN** 提示词包含 `/api/media/` 以及使用 Markdown 链接或图片语法引用的说明

### Requirement: 前端 Markdown 解析站内媒体地址

`RichContent` 的 Markdown 渲染 SHALL 把以 `/api/media/` 开头的链接与图片地址通过 `resolveMediaUrl` 转换为当前 API 基地址；链接渲染为可点击外链并保持 `target="_blank"` 与 `rel="noopener noreferrer"`；图片渲染为 `<img>`；不在此前缀的相对地址与非法协议链接 MUST 继续按纯文本渲染。

#### Scenario: Markdown 图片指向站内媒体

- **GIVEN** AI 回答内容为 `![头像](/api/media/media-1)`
- **WHEN** `RichContent` 渲染该回答
- **THEN** 图片元素 `src` 与 `resolveMediaUrl('/api/media/media-1')` 的返回值一致

#### Scenario: Markdown 链接指向站内媒体

- **GIVEN** AI 回答内容为 `[查看头像](/api/media/media-1)`
- **WHEN** `RichContent` 渲染该回答
- **THEN** 链接 `href` 与 `resolveMediaUrl('/api/media/media-1')` 的返回值一致

#### Scenario: 其它相对地址不成为链接

- **GIVEN** AI 回答内容包含指向 `/other/path` 的 Markdown 链接
- **WHEN** `RichContent` 渲染该回答
- **THEN** 该内容以文本形式展示，不生成可点击链接
