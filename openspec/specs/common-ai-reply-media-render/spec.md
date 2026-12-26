# common-ai-reply-media-render Specification

## Purpose

让 AI 回复中引用的服务器本地媒体（图片、音频、视频、文件）可以像本人上传的附件一样在消息流内直接播放、预览或下载，并保证证据里的媒体访问地址始终与当前可见性一致。

## Requirements

### Requirement: 证据媒体访问地址按当前可见性注入

对来源类型为 `image`、`audio`、`video`、`file` 且存在关联媒体记录的 memory 切片，组装对话证据时系统 SHALL 按请求模式与媒体当前 `visibility` 在证据正文追加独立一行 `媒体访问地址：/api/media/<mediaId>`：游客模式仅当媒体 `visibility='public'` 时追加；本人模式当媒体 `visibility` 为 `public` 或 `owner` 时追加；关联媒体记录缺失时不追加。非媒体来源切片与 Wiki 切片 MUST NOT 追加该行，每条证据的地址行 MUST 只出现一次。

#### Scenario: 游客检索公开媒体且历史切片缺少访问地址

- **GIVEN** 来源 S 的 `source_type='video'`、`source_ref_id='media-1'`、`visibility='public'`，关联媒体 `media-1` 的 `visibility='public'`，切片正文为 `15265709_3840_2160_60fps.mp4\n[媒体元数据] 类型：视频（video/mp4）；大小：29903031 字节`
- **WHEN** 游客提问并组装证据
- **THEN** 该条证据正文包含独立一行 `媒体访问地址：/api/media/media-1`

#### Scenario: 本人模式获得仅本人可见媒体的访问地址

- **GIVEN** 来源 S 的 `source_type='audio'`、`source_ref_id='media-3'`、`visibility='owner'`，关联媒体 `media-3` 的 `visibility='owner'`
- **WHEN** 本人提问并组装证据
- **THEN** 该条证据正文包含独立一行 `媒体访问地址：/api/media/media-3`

#### Scenario: 媒体记录缺失时不注入地址

- **GIVEN** 来源 S 的 `source_type='image'`、`source_ref_id='media-missing'`，数据库中不存在 `id='media-missing'` 的媒体记录
- **WHEN** 本人提问并组装证据
- **THEN** 该条证据正文不包含 `媒体访问地址：/api/media/media-missing`

#### Scenario: 游客模式不获得仅本人可见媒体的访问地址

- **GIVEN** 来源 S 的 `source_type='file'`、`source_ref_id='media-3'`、`visibility='public'`，关联媒体 `media-3` 的 `visibility='owner'`
- **WHEN** 游客提问并组装证据
- **THEN** 该条证据正文不包含 `媒体访问地址：/api/media/media-3`

### Requirement: 证据剥离历史地址片段

组装对话证据前，系统 SHALL 从 memory 切片正文移除历史写入的地址片段：移除 `[媒体元数据]` 行内以 `；` 或 `;` 连接的 `访问地址：/api/media/<mediaId>`，并移除独占一行的 `访问地址：/api/media/<mediaId>`。移除后正文 MUST NOT 保留旧地址；非媒体来源切片与 Wiki 切片正文 MUST 保持原样。

#### Scenario: 历史切片自带旧访问地址时先剥离再注入

- **GIVEN** 来源 S 的 `source_type='audio'`、`source_ref_id='media-2'`、`visibility='public'`，关联媒体 `media-2` 的 `visibility='public'`，切片正文包含 `[媒体元数据] 类型：音频（audio/mpeg）；大小：3149583 字节；时长：197 秒；访问地址：/api/media/media-2`
- **WHEN** 游客提问并组装证据
- **THEN** 该条证据正文只包含独立一行 `媒体访问地址：/api/media/media-2`，不包含 `访问地址：/api/media/media-2` 与 `[；;]访问地址` 片段

#### Scenario: 游客证据中的旧地址在媒体仅本人可见时被完全移除

- **GIVEN** 来源 S 的 `source_type='file'`、`source_ref_id='media-3'`、`visibility='public'`，关联媒体 `media-3` 的 `visibility='owner'`，切片正文包含 `；访问地址：/api/media/media-3`
- **WHEN** 游客提问并组装证据
- **THEN** 该条证据正文不包含 `/api/media/media-3`

#### Scenario: 非媒体来源与 Wiki 切片不追加地址行

- **GIVEN** 证据包含一条 `source_type='text'` 的 memory 切片与一条 `source_kind='wiki'` 的切片，两者正文均不包含 `/api/media/`
- **WHEN** 游客提问并组装证据
- **THEN** 两条证据正文保持原样，不包含 `媒体访问地址：` 行

### Requirement: 入库切片不再固化媒体访问地址

媒体来源切片入库时，`[媒体元数据]` 行 SHALL 只包含类型与 MIME、大小、尺寸、时长，MUST NOT 写入 `访问地址：/api/media/<mediaId>`。历史已写入地址的切片保持原样，由证据组装阶段剥离并重新注入。

#### Scenario: 新入库的公开媒体切片不含访问地址

- **GIVEN** 来源 S 的 `source_type='audio'`、`source_ref_id='media-4'`、`visibility='public'`，关联媒体 `media-4` 的 `visibility='public'` 且有时长
- **WHEN** 入库任务为 S 生成切片
- **THEN** 切片正文包含 `[媒体元数据]` 行与 `时长：` 字段，不包含字符串 `/api/media/`

### Requirement: 媒体元数据读取接口

系统 SHALL 提供 `GET /api/media/:id/meta`，沿用 `GET /api/media/:id` 的可选本人鉴权与可见性判定，返回 HTTP 200 与 `MediaAssetView` JSON（`id`、`kind`、`originalName`、`mimeType`、`sizeBytes`、`width`、`height`、`durationMs`、`path`、`createdAt`），其中 `path` 固定为 `/api/media/<id>`，不返回文件二进制内容。访问判定：公开媒体未登录返回 200；`owner` 媒体未登录返回 401；`owner` 媒体本人返回 200；媒体不存在或非所属账号返回 404。

#### Scenario: 游客读取公开媒体元数据

- **GIVEN** `media-1` 为公开音频，`originalName='Kuroba-星茶会.mp3'`、`mimeType='audio/mpeg'`、`sizeBytes=3149583`、`durationMs=197000`
- **WHEN** 未登录客户端请求 `GET /api/media/media-1/meta`
- **THEN** 返回 HTTP 200，响应包含 `kind='audio'`、`originalName='Kuroba-星茶会.mp3'`、`mimeType='audio/mpeg'`、`sizeBytes=3149583`、`durationMs=197000`、`path='/api/media/media-1'`

#### Scenario: 游客读取仅本人可见媒体元数据被拒绝

- **GIVEN** `media-3` 的 `visibility='owner'`
- **WHEN** 未登录客户端请求 `GET /api/media/media-3/meta`
- **THEN** 返回 HTTP 401

#### Scenario: 本人读取自己的仅本人可见媒体元数据

- **GIVEN** `media-3` 的 `visibility='owner'`、`ownerId` 为当前登录本人
- **WHEN** 已登录本人请求 `GET /api/media/media-3/meta`
- **THEN** 返回 HTTP 200 与完整元数据字段

#### Scenario: 非所属账号读取媒体元数据

- **GIVEN** `media-3` 的 `visibility='owner'`、`ownerId` 不是当前登录账号
- **WHEN** 已登录非所属账号请求 `GET /api/media/media-3/meta`
- **THEN** 返回 HTTP 404

#### Scenario: 读取不存在的媒体元数据

- **GIVEN** 数据库中不存在 `id='media-missing'` 的媒体记录
- **WHEN** 客户端请求 `GET /api/media/media-missing/meta`
- **THEN** 返回 HTTP 404

### Requirement: 回复音频视频文件链接渲染为媒体卡片

对话消息渲染器 SHALL 识别 Markdown 链接地址为 `/api/media/<mediaId>` 的节点，按元数据接口返回的 `kind` 在消息流内渲染与本人上传消息一致的卡片：`audio` 渲染标题为 `originalName` 的自绘音频播放条；`video` 渲染带 `controls`、`playsinline`、`preload="metadata"` 的内嵌播放器与显示 `originalName` 的元信息行；`file` 渲染显示 `originalName`、`mimeType`、格式化大小并带 `download` 属性的下载卡片。页面内同一时刻只播放一条消息中的音频。

#### Scenario: 回复音频链接渲染为音频播放条

- **GIVEN** AI 回复包含 Markdown 链接 `[▶ 播放《Kuroba-星茶会》](/api/media/media-1)`，元数据接口返回 `kind='audio'`、`originalName='Kuroba-星茶会.mp3'`
- **WHEN** 消息完成渲染
- **THEN** 消息流内出现标题为 `Kuroba-星茶会.mp3` 的音频播放条，点击播放按钮后音频开始播放，页面不出现指向 `/api/media/media-1` 的锚点

#### Scenario: 回复视频链接渲染为内嵌视频卡片

- **GIVEN** AI 回复包含 Markdown 链接 `[看看这个视频](/api/media/media-1)`，元数据接口返回 `kind='video'`、`originalName='15265709_3840_2160_60fps.mp4'`
- **WHEN** 消息完成渲染
- **THEN** 消息流内出现带 `controls` 属性的视频元素，下方元信息行显示 `15265709_3840_2160_60fps.mp4`

#### Scenario: 回复文件链接渲染为下载卡片

- **GIVEN** AI 回复包含 Markdown 链接 `[下载附件](/api/media/media-5)`，元数据接口返回 `kind='file'`、`originalName='述职报告.pptx'`、`mimeType='application/vnd.openxmlformats-officedocument.presentationml.presentation'`、`sizeBytes=1048576`
- **WHEN** 消息完成渲染
- **THEN** 消息流内出现显示文件名、MIME 类型与 `1.0 MB` 大小的下载卡片，链接带有 `download` 属性与 `originalName`

### Requirement: 回复图片预览与媒体降级渲染

Markdown 链接指向 `/api/media/<mediaId>` 且元数据 `kind='image'` 时，渲染可点击缩略图，点击后打开现有图片预览层并支持点击遮罩与 Escape 关闭。Markdown 图片地址为 `/api/media/<mediaId>` 时继续直接显示图片，点击后打开同一图片预览层。同一 `mediaId` 的元数据在一次页面会话内 MUST 只成功请求一次。元数据加载中或读取失败时，媒体链接节点 SHALL 显示为不可点击文字，MUST NOT 输出指向 `/api/media/` 的锚点。外部 `http`、`https`、`mailto` 链接与上传消息渲染行为保持不变。

#### Scenario: 回复图片链接渲染为可预览缩略图

- **GIVEN** AI 回复包含 Markdown 链接 `[查看照片](/api/media/media-6)`，元数据接口返回 `kind='image'`、`originalName='m1907.jpeg'`
- **WHEN** 用户点击缩略图
- **THEN** 打开图片预览层显示该图片，按 Escape 或点击遮罩后关闭

#### Scenario: Markdown 图片可点击预览

- **GIVEN** AI 回复包含 Markdown 图片 `![头像](/api/media/media-7)`
- **WHEN** 用户点击图片
- **THEN** 打开图片预览层显示完整图片地址，按 Escape 或点击遮罩后关闭

#### Scenario: 元数据加载失败时降级为纯文本

- **GIVEN** AI 回复包含 Markdown 链接 `[播放音频](/api/media/media-8)`，元数据接口返回 HTTP 401 或 HTTP 404
- **WHEN** 消息完成渲染
- **THEN** 该节点显示文字 `播放音频`，不出现锚点、音频播放器与视频元素

#### Scenario: 同一媒体元数据只请求一次且按登录态隔离

- **GIVEN** 一条会话中两条回复都包含 `/api/media/media-1` 的 Markdown 链接，登录态未变化
- **WHEN** 两条回复先后渲染
- **THEN** 元数据接口只被成功请求一次，两条回复均渲染媒体卡片

#### Scenario: 流式回复与历史恢复保持一致

- **GIVEN** AI 流式回复逐字输出 `[播放](/api/media/media-1)` 直至结束；本人刷新页面重新加载该会话；游客刷新页面从 IndexedDB 恢复本地历史
- **WHEN** 流式输出补全 Markdown 链接后、会话重新加载后、游客历史恢复后分别渲染
- **THEN** 三种情形均按媒体类型渲染内联卡片，页面不出现指向 `/api/media/` 的锚点

#### Scenario: 上传消息渲染保持不变

- **GIVEN** 本人消息携带一段音频附件 `media-1`
- **WHEN** 消息渲染
- **THEN** 音频播放条标题、样式与交互与变更前一致

### Requirement: 系统提示词约束媒体引用方式

游客与本人系统提示词 SHALL 包含媒体引用约定：证据中的 `媒体访问地址：/api/media/<mediaId>` 表示媒体可访问；用户要求播放、展示、查看该媒体时，音频、视频、文件必须使用 Markdown 链接 `[名称](/api/media/<mediaId>)`，图片必须使用 Markdown 图片 `![名称](/api/media/<mediaId>)`，原样引用证据地址；证据未给出地址时必须如实说明未公开或无法直接播放、查看，不得编造地址。本人提示词 SHALL 说明可引用 `public` 与 `owner` 媒体地址；游客提示词 SHALL 说明只能引用公开媒体地址。

#### Scenario: 游客提问播放已公开歌曲

- **GIVEN** 游客提问「你喜欢听什么歌？给我放一首」，证据包含公开音频来源的 `媒体访问地址：/api/media/media-2`
- **WHEN** 构造游客对话上下文
- **THEN** 系统提示词包含 Markdown 链接引用规则与「不得编造媒体地址」约束，且证据包含 `媒体访问地址：/api/media/media-2`

#### Scenario: 本人提问展示仅本人可见视频

- **GIVEN** 本人提问「播放我今天上传的那段视频」，证据包含 `visibility='owner'` 视频来源的 `媒体访问地址：/api/media/media-9`
- **WHEN** 构造本人对话上下文
- **THEN** 系统提示词包含 Markdown 链接引用规则与本人可引用 `owner` 媒体地址的说明，且证据包含 `媒体访问地址：/api/media/media-9`

#### Scenario: 证据没有媒体地址时不得声称可播放

- **GIVEN** 游客提问某条仅本人可见音频，游客检索结果不包含该音频来源
- **WHEN** 构造游客对话上下文
- **THEN** 系统提示词要求证据未给出地址时如实说明未公开或无法直接播放，不得编造 `/api/media/` 地址
