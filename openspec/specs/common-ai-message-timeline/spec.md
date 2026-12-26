# common-ai-message-timeline Specification

## Purpose

为对话消息与知识库证据建立可比较的时间语义，使游客与本人模式下模型都能获知每条历史消息的发送或回复时间、资料录入与更新时间，以及当前时间，从而在资料于上次回答之后新增或更新时，准确说明「某时更新，现在可以回答」。

## Requirements

### Requirement: 消息发送时间与回复时间可追溯

系统 SHALL 为每条本人消息视图提供 `sentAt` 与 `repliedAt` 字段：用户消息 `sentAt` 取 `createdAt` 且 `repliedAt` 为 `null`；助手消息 `sentAt` 为 `null`，`repliedAt` 在 `status` 为 `completed`、`aborted`、`failed` 时取 `updatedAt`，在 `status` 为 `streaming` 时为 `null`。游客本地消息 SHALL 在 IndexedDB 持久化 `sentAt`（用户消息发送时间）与 `repliedAt`（助手消息完成、中止或失败时间），读取旧记录缺少这两个字段时 MUST 回退到 `createdAt`。

#### Scenario: 本人用户消息视图

- **GIVEN** 本人会话中存在一条 `role=user`、`createdAt=1798270380000` 的消息
- **WHEN** 查询会话消息
- **THEN** 该消息视图中 `sentAt=1798270380000` 且 `repliedAt=null`

#### Scenario: 本人助手消息回复完成

- **GIVEN** 本人会话中一条 `role=assistant` 消息由 `streaming` 更新为 `completed`，`createdAt=1798270380001`，最终 `updatedAt=1798270392000`
- **WHEN** 查询会话消息
- **THEN** 该消息视图中 `sentAt=null` 且 `repliedAt=1798270392000`

#### Scenario: 本人助手消息仍在流式生成

- **GIVEN** 本人会话中一条 `role=assistant` 消息 `status=streaming`
- **WHEN** 查询会话消息
- **THEN** 该消息视图中 `sentAt=null` 且 `repliedAt=null`

#### Scenario: 游客助手消息记录回复时间

- **GIVEN** 游客发送消息后本地助手占位消息处于 `streaming`
- **WHEN** 回答流式结束并进入 `completed`、`aborted` 或 `failed`
- **THEN** 本地消息写入 `repliedAt` 为结束时刻毫秒数，并以该字段保存到 IndexedDB

#### Scenario: 旧游客本地记录兼容

- **GIVEN** IndexedDB 中存在只包含 `id`、`role`、`content`、`createdAt`、`status` 的旧版本消息
- **WHEN** 重新加载游客本地历史
- **THEN** 消息正常展示且时间字段回退使用 `createdAt`

### Requirement: 游客历史请求携带并校验消息时间

系统 SHALL 允许游客请求的 `history` 条目携带可选 `sentAt` 与 `repliedAt` 毫秒时间戳；两者存在时 MUST 为大于 0 的整数且不大于服务端当前时间加 60000 毫秒，否则 MUST 返回 400 且错误信息为 `历史消息时间格式不正确`。`role=user` 的历史条目只采用 `sentAt`，`role=assistant` 的历史条目只采用 `repliedAt`，另一种角色的时间字段 MUST 被忽略；缺少这两个字段的历史条目 MUST 被接受且不附带时间。

#### Scenario: 合法时间通过校验

- **GIVEN** 游客请求 `history` 中用户条目携带 `sentAt=1798270380000`、助手条目携带 `repliedAt=1798270392000`
- **WHEN** 服务端解析游客请求
- **THEN** 解析结果保留对应用户条目的 `sentAt` 与助手条目的 `repliedAt`

#### Scenario: 非法时间返回 400

- **GIVEN** 游客请求 `history` 某条目携带 `sentAt=-1`、`sentAt=1.5`、`sentAt="abc"` 或 `sentAt` 晚于当前时间 60000 毫秒以上
- **WHEN** 服务端解析游客请求
- **THEN** 请求被拒绝并返回 400，错误信息为 `历史消息时间格式不正确`

#### Scenario: 旧客户端不带时间兼容

- **GIVEN** 游客请求 `history` 条目仅包含 `role` 与 `content`
- **WHEN** 服务端解析游客请求
- **THEN** 请求通过校验，历史条目的 `sentAt` 与 `repliedAt` 均为 `undefined`

#### Scenario: 角色与时间字段不匹配时忽略

- **GIVEN** 游客请求的 `user` 条目只携带 `repliedAt`，`assistant` 条目只携带 `sentAt`
- **WHEN** 服务端解析游客请求
- **THEN** 两条历史条目的 `sentAt` 与 `repliedAt` 均为 `undefined`

### Requirement: 知识库切片返回来源资料时间

系统 SHALL 在知识切片记录上提供可选 `sourceCreatedAt` 与 `sourceUpdatedAt`：`sourceKind=memory` 时分别取 `memory_source.created_at` 与 `memory_source.updated_at`；`sourceKind=wiki` 时分别取 `wiki_page.created_at` 与 `wiki_page.updated_at`。知识切片查询（按来源、按 ID、全文检索、向量检索）返回的记录 MUST 包含这两个字段，来源行缺失时 MUST 为 `undefined`。

#### Scenario: 记忆来源切片带时间

- **GIVEN** `memory_source` 某行 `created_at=1798270440000`、`updated_at=1798270443000` 并关联一条 `source_kind=memory` 的切片
- **WHEN** 通过全文检索或按 ID 读取该切片
- **THEN** 返回的切片记录 `sourceCreatedAt=1798270440000` 且 `sourceUpdatedAt=1798270443000`

#### Scenario: Wiki 来源切片带时间

- **GIVEN** `wiki_page` 某行 `created_at=1798200000000`、`updated_at=1798260000000` 并关联一条 `source_kind=wiki` 的切片
- **WHEN** 读取该切片
- **THEN** 返回的切片记录 `sourceCreatedAt=1798200000000` 且 `sourceUpdatedAt=1798260000000`

#### Scenario: 来源行缺失

- **GIVEN** 一条切片的 `source_id` 在 `memory_source` 中不存在
- **WHEN** 读取该切片
- **THEN** 切片记录正常返回且 `sourceCreatedAt` 与 `sourceUpdatedAt` 均为 `undefined`

### Requirement: 对话历史向模型逐条标注时间

系统 SHALL 在 Asia/Shanghai 时区把历史消息时间格式化为 `YYYY-MM-DD HH:mm:ss`：`role=user` 且存在 `sentAt` 时在内容前加一行 `[发送时间 <时间>]`；`role=assistant` 且存在 `repliedAt` 时在内容前加一行 `[回复时间 <时间>]`；时间缺失时 MUST 保持原内容不加前缀。本人历史 MUST 使用数据库消息的 `createdAt` 作为用户发送时间、`updatedAt` 作为助手回复时间；游客历史 MUST 使用解析后的请求时间。当前用户消息正文 MUST 保持原样不加前缀。

#### Scenario: 本人历史消息带时间前缀

- **GIVEN** 本人会话中用户消息 `createdAt=1798270380000`、助手消息 `updatedAt=1798270392000`
- **WHEN** 构造本人对话上下文
- **THEN** 用户历史消息内容以 `[发送时间 2026-12-26 15:33:00]` 开头，助手历史消息内容以 `[回复时间 2026-12-26 15:33:12]` 开头

#### Scenario: 游客历史消息带时间前缀

- **GIVEN** 游客请求历史中用户条目 `sentAt=1798270380000`、助手条目 `repliedAt=1798270440000`
- **WHEN** 构造游客对话上下文
- **THEN** 用户历史消息内容以 `[发送时间 2026-12-26 15:33:00]` 开头，助手历史消息内容以 `[回复时间 2026-12-26 15:34:00]` 开头

#### Scenario: 缺失时间不添加前缀

- **GIVEN** 某条历史消息没有 `sentAt` 也没有 `repliedAt`
- **WHEN** 构造对话上下文
- **THEN** 该历史消息内容与原始内容完全一致，不包含 `[发送时间` 与 `[回复时间` 字样

### Requirement: 知识证据向模型标注资料录入与更新时间

系统 SHALL 在上下文证据块中标注每个来源的录入时间与更新时间，格式为在来源名称后追加 `（<sourceKind>，录入时间 <YYYY-MM-DD HH:mm:ss>，更新时间 <YYYY-MM-DD HH:mm:ss>）`；`sourceCreatedAt` 或 `sourceUpdatedAt` 缺失时 MUST 分别回退到切片 `createdAt` 或 `updatedAt`；图谱关系行的证据标注 MUST 追加证据切片更新时间。时间格式化 MUST 使用 Asia/Shanghai 时区。

#### Scenario: 证据块包含资料时间

- **GIVEN** 检索返回一条来源标题为「音乐偏好」、`sourceKind=memory`、`sourceCreatedAt=1798270440000`、`sourceUpdatedAt=1798270443000` 的切片
- **WHEN** 构造本人或游客对话上下文
- **THEN** 系统提示词证据块包含 `来源：音乐偏好（memory，录入时间 2026-12-26 15:34:00，更新时间 2026-12-26 15:34:03）`

#### Scenario: 来源时间缺失回退到切片时间

- **GIVEN** 检索返回的切片没有 `sourceCreatedAt` 与 `sourceUpdatedAt`，切片自身 `createdAt=1798270440000`、`updatedAt=1798270443000`
- **WHEN** 构造对话上下文
- **THEN** 证据块仍包含 `录入时间 2026-12-26 15:34:00` 与 `更新时间 2026-12-26 15:34:03`

#### Scenario: 图谱关系证据带更新时间

- **GIVEN** 检索返回一条关系，其 `sourceChunkId` 对应证据切片 `updatedAt=1798270443000`
- **WHEN** 构造对话上下文
- **THEN** 图谱关系行包含 `证据：<证据标题>（更新：2026-12-26 15:34:03）`

### Requirement: 系统提示词提供当前时间与时间对比规则

系统 SHALL 在游客与本人两种模式的系统提示词中写入当前时间 `当前时间：<YYYY-MM-DD HH:mm:ss>（Asia/Shanghai）` 以及同一份「时间约定」。时间约定 MUST 要求模型：此前回复表示没有某项记录，而本次检索证据的资料更新时间晚于此前回复时间时，明确说明该信息在某时新增或更新、此前确实没有记录、现在可以回答，不得把此前如实回答说成答错道歉；资料更新时间早于此前回复时间且当时已存在该资料时，才说明此前回答有误并致歉；回答中引用时间使用自然表达，不得原样输出 `[发送时间 <YYYY-MM-DD HH:mm:ss>]`、`[回复时间 <YYYY-MM-DD HH:mm:ss>]`、`录入时间`、`更新时间` 这些元数据标记格式。

#### Scenario: 游客系统提示词包含当前时间与时间约定

- **GIVEN** 游客发送一条消息
- **WHEN** 构造游客对话上下文
- **THEN** 系统提示词包含 `当前时间：`、`（Asia/Shanghai）` 与 `时间约定`，且仍不包含 `联网约定` 与 `web_search`

#### Scenario: 本人系统提示词包含当前时间与时间约定

- **GIVEN** 本人发送一条消息
- **WHEN** 构造本人对话上下文
- **THEN** 系统提示词包含 `当前时间：`、`（Asia/Shanghai）`、`时间约定` 与既有的 `联网约定`

#### Scenario: 资料在上一轮回复后更新

- **GIVEN** 历史助手消息回复时间为 `2026-12-26 15:33:12`，内容包含没有音乐偏好记录；本次证据为音乐偏好记忆，资料更新时间为 `2026-12-26 15:34:05`
- **WHEN** 模型基于该上下文生成回答
- **THEN** 回答说明音乐偏好信息在 `15:34` 新增或更新、此前 `15:33` 确实没有记录，现在可以给出记录中的音乐偏好，且不出现把此前回答称为答错的表述

#### Scenario: 资料早在上一轮回复前已存在

- **GIVEN** 历史助手消息回复时间为 `2026-12-26 15:33:12`，内容包含没有音乐偏好记录；本次证据资料更新时间为 `2026-12-20 10:00:00`
- **WHEN** 模型基于该上下文生成回答
- **THEN** 时间约定要求模型说明此前回答有误并致歉，再给出证据中的音乐偏好

### Requirement: 前端按角色展示发送时间与回复时间

前端消息列表 SHALL 对用户消息展示 `sentAt` 回退 `createdAt` 的时间，对助手消息展示 `repliedAt` 回退 `createdAt` 的时间；游客模式下发送请求组装历史时，用户条目 MUST 携带 `sentAt`（回退 `createdAt`），助手条目 MUST 携带 `repliedAt`（回退 `createdAt`）；本人模式下从消息接口读取 `sentAt` 与 `repliedAt` 并存进本地消息模型。

#### Scenario: 桌面端与窄屏展示回复时间

- **GIVEN** 助手消息 `createdAt` 为 15:33、`repliedAt` 为 15:34
- **WHEN** 渲染消息列表
- **THEN** 助手气泡下方展示 15:34，用户气泡下方展示该消息 `sentAt` 对应时间

#### Scenario: 游客请求历史携带时间

- **GIVEN** 游客当前对话包含已完成用户消息 `sentAt=1798270380000` 与助手消息 `repliedAt=1798270392000`
- **WHEN** 游客发送下一条消息
- **THEN** 请求体 `history` 中用户条目包含 `sentAt=1798270380000`，助手条目包含 `repliedAt=1798270392000`

#### Scenario: 本人历史消息时间来自接口

- **GIVEN** 本人打开历史会话，消息接口返回用户消息 `sentAt=1798270380000` 与助手消息 `repliedAt=1798270392000`
- **WHEN** 加载该会话消息
- **THEN** 本地消息模型保存对应用户消息 `sentAt` 与助手消息 `repliedAt`，并在消息列表展示
