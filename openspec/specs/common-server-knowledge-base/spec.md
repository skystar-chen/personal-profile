# common-server-knowledge-base Specification

## Purpose

定义个人长期记忆与知识库服务端契约：统一业务表审计字段与毫秒时间戳，支持简历初始化、本人多模态录入、BGE-M3 向量与 FTS5 关键词 RRF 融合检索、轻量图谱子图展开、DeepSeek 增量 Wiki 编译与游客及本人之间的数据可见性隔离。

## Requirements

### Requirement: 业务表审计字段与毫秒时间戳

知识库与对话全部业务表 SHALL 包含 `id`、`created_by_id`、`created_by_name`、`created_at`、`updated_by_id`、`updated_by_name`、`updated_at` 七个通用字段；`id` MUST 为 UUIDv7；`created_at` 与 `updated_at` MUST 以 INTEGER 毫秒时间戳存储；本人操作 MUST 记录本人账号 `id` 与展示名，启动初始化与定时任务 MUST 记录 `system` 与 `系统`；sqlite-vec 虚拟表与 FTS5 虚拟表为由 `knowledge_chunk` 同步的派生索引表，不要求审计字段；前端请求与响应中的时间字段 MUST 为毫秒时间戳数字。

#### Scenario: 业务表通用字段检查

- **WHEN** 检查 `owner_account`、`auth_session`、`chat_conversation`、`chat_message`、`media_asset`、`memory_source`、`knowledge_chunk`、`ingest_job`、`graph_node`、`graph_edge`、`wiki_page`、`wiki_page_version`、`wiki_compile_run` 的表结构
- **THEN** 每张表均包含七个通用字段，且 `created_at` 与 `updated_at` 列类型为 INTEGER

#### Scenario: 定时任务写入审计字段

- **WHEN** 每周 Wiki 编译任务写入 `wiki_page` 与 `wiki_compile_run`
- **THEN** 记录的 `created_by_id` 与 `updated_by_id` 为 `system`，`created_by_name` 与 `updated_by_name` 为 `系统`

#### Scenario: 前端毫秒时间戳交互

- **WHEN** 前端提交消息或查询会话历史
- **THEN** 请求与响应中的 `createdAt`、`updatedAt`、`lastMessageAt` 均为毫秒时间戳数字，前端展示时再格式化为本地时间

### Requirement: 简历档案初始化入库

server SHALL 在启动时把 `profile` 表中的陈星星简历按区块写入 `memory_source`（`source_type=profile`，`visibility=public`）与 `knowledge_chunk`，并生成 BGE-M3 向量与 FTS5 分词索引；初始化 MUST 以内容哈希保证幂等，简历内容未变化时 MUST NOT 重复生成切片；现有 `profile` 表结构与 `GET /api/profile` 行为 MUST 保持不变；Ollama 不可用时 MUST 先完成切片与关键词索引并把向量任务留在队列，不得阻塞服务启动；首次初始化且不存在已发布 Wiki 页面且 DeepSeek 密钥可用时 SHALL 异步触发一次基础 Wiki 编译。

#### Scenario: 首次启动完成简历入库

- **WHEN** 空 `ai.db` 启动且 `profile.db` 存在陈星星简历
- **THEN** `memory_source` 存在 `source_type=profile` 且 `visibility=public` 的记录
- **AND** `knowledge_chunk` 存在对应切片，FTS5 可检索「前端开发工程师」，sqlite-vec 存在 1024 维向量

#### Scenario: 简历未变化时重启跳过

- **WHEN** 简历内容未变化时再次启动 server
- **THEN** `memory_source` 与 `knowledge_chunk` 的记录数量保持不变，不新增重复切片与向量

#### Scenario: Embedding 不可用时启动不阻塞

- **WHEN** Ollama 服务不可用且 server 启动
- **THEN** server 在 30 秒内完成启动并通过 `GET /api/health`
- **AND** 向量生成任务保留在 `ingest_job` 中待重试

#### Scenario: 简历接口保持不变

- **WHEN** 初始化完成后请求 `GET /api/profile`
- **THEN** 返回结构与初始化前一致，仍为 200 与完整简历聚合 JSON

### Requirement: 本人录入与多媒体元数据入库

本人每条消息落库后 server SHALL 写入 `memory_source`（`visibility=public`，关联 `chat_message` 与媒体标识）并创建入库任务：文本直接作为原始内容；文本中的网文链接由服务端抓取正文，仅允许 `http` 与 `https` 协议、禁止回环与私网地址、限制重定向 3 次与响应体 2MB；可解析文件（txt、md、pdf、docx、xlsx、csv、html）MUST 抽取正文；图片、音频、视频首版 MUST 仅以原始文件名、本人输入说明、MIME、大小与可获取的宽高、时长作为索引内容，不执行 OCR、语音转写与视频内容识别；录入任务异步执行，失败 MUST NOT 影响已返回的助手回复。

#### Scenario: 本人文本消息入库

- **WHEN** 已登录本人发送「我平时喜欢打羽毛球和摄影」
- **THEN** 助手回复完成后 `memory_source` 新增 `visibility=public` 记录，内容包含该文本，且 `wiki_dirty=1`
- **AND** 对应 `knowledge_chunk` 可被关键词与向量检索命中

#### Scenario: 网文链接抓取

- **WHEN** 本人发送包含公开文章链接的文本
- **THEN** 服务端抓取页面正文并写入 `memory_source` 与切片
- **AND** 助手回复不被抓取耗时阻塞

#### Scenario: 链接指向内网地址被拒绝

- **WHEN** 本人发送指向 `http://127.0.0.1` 或 `http://10.0.0.1` 的链接
- **THEN** 服务端拒绝抓取该链接并记录失败原因，不发起内网请求

#### Scenario: 图片与音视频仅做元数据索引

- **WHEN** 本人上传图片并附带说明「这是我去年在海边拍的照片」
- **THEN** `memory_source` 索引内容包含原始文件名、说明文本、MIME 与大小，`media_asset` 保存可播放媒体记录
- **AND** 服务端不调用 OCR 或语音转写服务

### Requirement: 入库任务队列与重试

知识库入库 SHALL 通过 `ingest_job` 持久化任务，任务类型 MUST 为 `chunk`、`embed`、`graph`；状态 MUST 为 `pending`、`running`、`succeeded`、`failed`，并记录 `attempts`、`next_run_at`、`error_message` 与通用审计字段；后台工作线程 SHALL 轮询待执行任务，失败任务按指数退避重试，最多尝试 5 次后标记 `failed` 并写入日志；服务启动时 MUST 将遗留的 `running` 任务重置为 `pending`。

#### Scenario: 任务失败后重试

- **WHEN** `embed` 任务首次执行因 Ollama 超时失败
- **THEN** 任务状态回到 `pending`，`attempts` 加 1，`next_run_at` 设置为退避后的毫秒时间戳

#### Scenario: 连续失败达到上限

- **WHEN** 同一任务连续失败 5 次
- **THEN** 任务状态变为 `failed` 并记录 `error_message`，后续不再自动执行

#### Scenario: 服务重启恢复任务

- **WHEN** 服务在任务状态为 `running` 时被终止并重新启动
- **THEN** 该任务状态被重置为 `pending` 并被工作线程重新领取

### Requirement: 切块与 RAG 混合检索

知识库 SHALL 将来源正文按 400 至 700 字符切块、相邻切片重叠约 80 字符；切片向量 MUST 由 BGE-M3 生成并写入 sqlite-vec，维度为 1024；关键词索引 MUST 将中文分词结果写入 FTS5；检索时 SHALL 分别取向量 Top30 与 BM25 Top30，使用 RRF（k=60，`score = Σ 1/(k + rank)`）融合并按切片 `id` 去重，最终取 Top8 注入上下文；检索 MUST 在数据访问层按 `visibility` 过滤；Ollama 不可用时检索 SHALL 退化为 FTS5 单路并记录告警；无命中时 MUST 返回空证据。

#### Scenario: 双路召回 RRF 融合

- **WHEN** 以「项目经历」查询知识库且向量与关键词均命中同一批切片
- **THEN** 返回结果按 RRF 融合分数降序排列且切片 `id` 不重复，最多返回 8 条

#### Scenario: 游客检索过滤专属内容

- **WHEN** 检索请求身份为游客且库中存在 `visibility=owner` 的切片
- **THEN** 返回结果只包含 `visibility=public` 的切片，`owner` 切片数量为 0

#### Scenario: Embedding 服务不可用时退化

- **WHEN** 查询时 Ollama 不可用但 FTS5 可用
- **THEN** 检索返回 FTS5 关键词结果并记录告警日志，不返回 HTTP 500

#### Scenario: 知识库无命中

- **WHEN** 查询词在知识库中既无向量命中又无关键词命中
- **THEN** 检索返回空数组，上下文组装不注入虚构证据

### Requirement: BGE-M3 本地 Embedding

Embedding 客户端 SHALL 调用 `OLLAMA_BASE_URL` 的 `/api/embed` 接口，模型固定为 `bge-m3`；客户端 MUST 校验每个返回向量长度为 1024，不符时 MUST 判定任务失败并记录错误；批量向量生成 SHALL 分批发送，单次请求 MUST 设置超时并限制重试次数。

#### Scenario: 批量生成向量

- **WHEN** 待索引文本包含 12 个切片且 Ollama 服务正常
- **THEN** 客户端分批请求 `/api/embed` 并返回 12 个 1024 维向量

#### Scenario: 向量维度异常

- **WHEN** Ollama 返回的向量维度不是 1024
- **THEN** 当前 Embedding 任务标记为 `failed` 并记录「向量维度不为 1024」错误信息

### Requirement: 轻量 GraphRAG 实体关系图

切片生成后 SHALL 调用 DeepSeek JSON 模式抽取实体与关系并写入 `graph_node` 与 `graph_edge`，节点 MUST 包含名称、规范化名称、类型、别名与摘要，边 MUST 包含起点、终点、关系类型、描述、来源 `chunk_id` 与 `visibility`；同名实体与别名 SHALL 归并到同一节点；单次抽取 SHALL 约束输出规模，实体最多 10 个、关系最多 10 条、每个实体别名最多 2 个、实体摘要与关系描述各不超过 40 字；检索时 SHALL 先从查询中匹配种子实体，再沿 `graph_edge` 展开 1 至 2 跳子图，将三元组与来源切片证据注入上下文；游客检索 MUST 只遍历 `visibility=public` 的节点与边；单个切片抽取失败 MUST 记录警告并继续处理其余切片；全部切片抽取失败时 MUST 通过 `ingest_job` 重试；至少一个切片抽取成功且存在失败切片时 SHALL 将来源标记为 `ready` 并记录失败切片标识。

#### Scenario: 抽取并写入图谱

- **WHEN** 切片正文包含「我在货拉拉做前端开发」且图谱任务执行成功
- **THEN** `graph_node` 存在人物与公司实体，`graph_edge` 存在带来源 `chunk_id` 的关系边

#### Scenario: 两跳子图展开

- **WHEN** 查询命中实体「陈星星」并存在「陈星星 → 货拉拉 → 依时系统」两跳路径
- **THEN** 图谱检索返回该两跳内节点、关系边与各自来源证据

#### Scenario: 游客图谱过滤

- **WHEN** 图中同时存在 `visibility=public` 与 `visibility=owner` 的边
- **THEN** 游客检索结果只包含 `public` 边与其可达的 `public` 节点

#### Scenario: 图谱抽取失败重试

- **WHEN** DeepSeek 返回内容不是合法 JSON 或请求失败
- **THEN** `graph` 任务按退避策略重试，不删除原始 `memory_source` 与切片

#### Scenario: 单个切片失败不影响其余切片

- **WHEN** 某来源包含 2 个待抽取切片，第 1 个切片抽取失败而第 2 个切片抽取成功
- **THEN** 第 2 个切片的实体与关系写入 `graph_node` 与 `graph_edge`，任务标记为成功，来源 `ingest_status` 更新为 `ready`，日志记录失败切片标识
- **AND** 第 1 个切片不写入部分节点或关系边

#### Scenario: 全部切片失败才重试任务

- **WHEN** 某来源的全部待抽取切片均抽取失败
- **THEN** `graph` 任务按既有退避策略重试，来源 `ingest_status` 不更新为 `ready`

### Requirement: LLM Wiki 每周增量编译

server SHALL 按 `WIKI_COMPILE_CRON`（默认 `0 3 * * 1`，时区 `Asia/Shanghai`）每周一 03:00 触发 Wiki 编译，`WIKI_COMPILE_ENABLED=false` 时 MUST 跳过调度；编译先读取 `memory_source.wiki_dirty=1` 的记录，数量为 0 时 MUST 写入 `wiki_compile_run.status=skipped` 且 MUST NOT 调用 DeepSeek；存在脏数据时 SHALL 调用 DeepSeek 按受影响主题增量更新或新建 `wiki_page`，旧版本 MUST 写入 `wiki_page_version`，正文 MUST 带来源引用，并同步更新 Wiki 的 `knowledge_chunk`、向量与 FTS5；全部成功后才 SHALL 清除脏标记并推进水位，失败 MUST 保留上一版并保持脏标记。

#### Scenario: 无变化时跳过编译

- **WHEN** 定时任务触发时 `memory_source` 中 `wiki_dirty=1` 的记录数量为 0
- **THEN** 新增一条 `wiki_compile_run` 记录且 `status=skipped`、`changed_source_count=0`
- **AND** DeepSeek 调用次数为 0

#### Scenario: 有新增记忆时增量更新

- **WHEN** 本人在周一 03:00 前录入了新的生活日志且 `wiki_dirty=1`
- **THEN** 编译任务更新受影响的 Wiki 主题页或新建页面，旧内容进入 `wiki_page_version`
- **AND** 页面正文包含来源引用，更新后的 Wiki 切片可被检索
- **AND** 编译成功后对应 `memory_source.wiki_dirty` 更新为 0

#### Scenario: 编译失败保留上一版

- **WHEN** DeepSeek 在某主题页编译过程中报错
- **THEN** 该主题页上一版已发布内容保持不变，`memory_source.wiki_dirty` 保持为 1
- **AND** `wiki_compile_run.status` 记录为 `failed` 并保存 `error_message`

### Requirement: Wiki 编译并发控制与手动触发

Wiki 编译 MUST 通过数据库锁与进程内互斥保证同一时刻只有一个编译任务运行；定时编译运行期间本人调用 `POST /api/knowledge/wiki/compile` MUST 返回 HTTP 409 与文案「知识库编译正在进行中」；空闲时调用 SHALL 返回 HTTP 200 与新建的 `wiki_compile_run` 记录并异步执行编译；编译记录 MUST 保存触发方式、状态、变更来源数、新增页面数、更新页面数与毫秒起止时间；服务异常重启后遗留的 `running` 记录 MUST 被标记为 `failed`。

#### Scenario: 防止并发编译

- **WHEN** 定时编译正在运行时本人手动触发 `POST /api/knowledge/wiki/compile`
- **THEN** 手动触发返回 HTTP 409 与文案「知识库编译正在进行中」，不启动第二个编译任务

#### Scenario: 手动触发编译

- **WHEN** 已登录本人且当前无编译任务运行时调用 `POST /api/knowledge/wiki/compile`
- **THEN** 返回 HTTP 200 与包含 `trigger=manual`、`status=running` 与毫秒时间戳的编译运行记录，随后异步完成增量编译

#### Scenario: 重启恢复遗留运行记录

- **WHEN** 服务在 `wiki_compile_run.status=running` 时被终止并重新启动
- **THEN** 该运行记录状态被更新为 `failed` 并写入 `error_message`，后续定时任务可正常启动新编译

### Requirement: DeepSeek 调用与密钥安全

server SHALL 通过环境变量 `DEEPSEEK_API_KEY`、`DEEPSEEK_BASE_URL`、`DEEPSEEK_CHAT_MODEL`（优先 `deepseek-flash`）与 `DEEPSEEK_FALLBACK_CHAT_MODEL`（默认 `deepseek-chat`，主模型不可用时自动回退）调用 DeepSeek，覆盖游客范围分类、主问答流式生成、图谱抽取与 Wiki 编译；JSON 类调用 MUST 使用低温度并校验返回 JSON 结构，网络错误与 429、5xx MUST 按配置有限重试；`DEEPSEEK_API_KEY` MUST NOT 出现在源码、日志、错误响应、数据库与前端构建产物；密钥缺失时 AI 接口 MUST 返回 HTTP 503 与文案「AI 服务未配置」，`GET /api/health` 与 `GET /api/profile` 必须继续返回 200。

#### Scenario: 缺少 DeepSeek 密钥时优雅降级

- **WHEN** 启动时未设置 `DEEPSEEK_API_KEY`
- **THEN** 请求 `POST /api/chat/guest/stream` 返回 HTTP 503 与「AI 服务未配置」
- **AND** `GET /api/health` 与 `GET /api/profile` 仍返回 HTTP 200

#### Scenario: 日志与响应不泄露密钥

- **WHEN** DeepSeek 调用失败并记录错误日志与返回错误响应
- **THEN** 日志与响应中不包含 `DEEPSEEK_API_KEY` 原值

### Requirement: 知识可见性与权限隔离

`memory_source`、`knowledge_chunk`、`graph_node`、`graph_edge`、`wiki_page` 与 `media_asset` SHALL 包含 `visibility` 字段，取值为 `public` 或 `owner`；首版本人录入的文本与媒体抽取元数据默认 `public`，本人原始会话、媒体原始文件与 Wiki 历史版本默认 `owner`；向量检索、FTS5 检索、图谱遍历与 Wiki 查询 MUST 在 SQL 或数据访问层强制附加可见性条件；游客请求 MUST NOT 读取任何 `owner` 记录；首版 MUST NOT 提供单条内容可见性切换接口。

#### Scenario: 本人录入默认公开

- **WHEN** 已登录本人发送一条文本消息
- **THEN** 新生成的 `memory_source` 与 `knowledge_chunk` 的 `visibility` 为 `public`
- **AND** 游客后续提问可以检索到该条内容

#### Scenario: 原始会话与媒体仅本人可读

- **WHEN** 未登录客户端尝试查询本人会话或读取本人上传的媒体
- **THEN** 请求返回 HTTP 401，不返回会话内容与媒体二进制

#### Scenario: 数据访问层强制过滤

- **WHEN** 游客对话触发向量、FTS5、图谱与 Wiki 四类检索
- **THEN** 四类查询均携带 `visibility=public` 条件，返回结果中不存在 `visibility=owner` 的记录

### Requirement: JSON 类模型输出截断检测与重试

DeepSeek JSON 类调用 SHALL 读取响应 `choices[0].finish_reason`；当 `finish_reason` 为 `length` 或返回内容不是合法 JSON 时，MUST 在同一调用内提升 `max_tokens` 有限重试：起始值为调用方传入的 `maxTokens`（未传为 2000），每次翻倍且不超过 8000，最多 3 次尝试；仍失败时 MUST 抛出包含截断或非法 JSON 原因的明确错误，不得将截断文本交给业务层解析；非 JSON 调用与网络错误重试策略保持既有行为。

#### Scenario: 截断后提升预算重试成功

- **WHEN** 首次请求 `max_tokens` 为 2000 且响应 `finish_reason=length`
- **THEN** 客户端以 `max_tokens=4000` 再次请求，响应为完整合法 JSON 时返回解析结果，不抛出错误

#### Scenario: 非法 JSON 有限重试

- **WHEN** 首次响应 `finish_reason=stop` 但正文不是合法 JSON，第二次响应为合法 JSON
- **THEN** 客户端提升 `max_tokens` 重试一次并返回解析结果

#### Scenario: 重试耗尽抛出明确错误

- **WHEN** 连续 3 次响应均为截断或非法 JSON
- **THEN** 客户端抛出包含「输出被截断」或「非法 JSON」字样的错误，调用方不写入图谱节点与关系边

#### Scenario: 截断响应不触发内层网络重试

- **WHEN** 首次请求响应 `finish_reason=length`
- **THEN** 客户端不在相同 `max_tokens` 下重复请求，直接提升预算重试
