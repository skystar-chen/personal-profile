# common-ai-wiki-compile-range Specification

## Purpose

为每周 Wiki 编译建立可记录、可续接、可跨范围补偿的时间范围契约，使 LLM 鉴权失败、服务不可用、欠费、超时或响应异常导致的编译失败不会造成来源内容长期漏编译。

## Requirements

### Requirement: 编译范围记录与起点计算

系统 SHALL 在 `wiki_compile_run` 持久化每次编译尝试的时间范围：`range_start_at` 为本次起点，`range_end_at` 为本次创建运行记录时读取的服务端当前毫秒时间快照。运行记录视图 `WikiCompileRunView` SHALL 暴露非负整数 `rangeStartAt` 与 `rangeEndAt`。每次新编译的起点 MUST 取最近一条 `status` 为 `succeeded` 或 `skipped` 的运行记录的 `range_end_at`；若该记录 `range_end_at` 为 0，MUST 回退使用该记录的 `watermark_after`；不存在 `succeeded` 或 `skipped` 记录时 MUST 取 0。`failed` 与 `running` 记录 MUST NOT 作为起点基准。

#### Scenario: 首次编译没有历史基准

- **GIVEN** `wiki_compile_run` 不存在 `succeeded` 或 `skipped` 记录
- **WHEN** 执行一次编译，创建运行记录时服务端时间为 `1798270380000`
- **THEN** 新运行记录 `range_start_at=0` 且 `range_end_at=1798270380000`

#### Scenario: 成功编译后接续上次范围终点

- **GIVEN** 最近一条 `succeeded` 运行记录 `range_start_at=1798270380000`、`range_end_at=1804875180000`，之后没有其他 `succeeded` 或 `skipped` 记录
- **WHEN** 下一次编译在服务端时间 `1811480000000` 执行
- **THEN** 新运行记录 `range_start_at=1804875180000` 且 `range_end_at=1811480000000`

#### Scenario: 失败运行不推进范围基线

- **GIVEN** 存在一条成功运行记录 A `range_end_at=1804875180000`，其后存在失败运行记录 B `range_start_at=1804875180000`、`range_end_at=1811480000000`
- **WHEN** 下一次编译在服务端时间 `1812000000000` 执行
- **THEN** 新运行记录的 `range_start_at=1804875180000`，不使用失败记录 B 的 `range_end_at`

#### Scenario: 旧运行记录回退 watermark_after

- **GIVEN** 最近一条 `succeeded` 运行记录的 `range_end_at=0` 且 `watermark_after=1798360380000`
- **WHEN** 下一次编译执行
- **THEN** 新运行记录的 `range_start_at=1798360380000`

#### Scenario: 跳过记录与失败记录排序

- **GIVEN** 存在成功记录 `range_end_at=1798270380000`、跳过记录 `range_end_at=1804875180000`、失败记录 `range_end_at=1811480000000`
- **WHEN** 计算下一次编译起点
- **THEN** 起点取跳过记录的 `1804875180000`，忽略失败记录的 `1811480000000`

### Requirement: 候选来源按时间范围与脏标记并集选取

系统 SHALL 选取全部 `visibility='public'` 且满足下列任一条件的 `memory_source` 作为本次候选来源：`wiki_dirty=1`；`updated_at > rangeStartAt` 且 `updated_at <= rangeEndAt`。候选来源 MUST 按 `updated_at` 升序、`id` 升序排序。非公开来源 MUST 被排除；`updated_at <= rangeStartAt` 且 `wiki_dirty=0` 的来源 MUST 被排除；`updated_at > rangeEndAt` 的来源 MUST 被留给下一次编译。

#### Scenario: 脏标记兜底旧来源

- **GIVEN** 来源 S 的 `updated_at=1700000000000`、`wiki_dirty=1`、`visibility='public'`，本次 `rangeStartAt=1798270380000`、`rangeEndAt=1804875180000`
- **WHEN** 查询候选来源
- **THEN** S 被纳入候选来源

#### Scenario: 时间范围补偿已清除脏标记的来源

- **GIVEN** 来源 S 的 `updated_at=1800000000000`、`wiki_dirty=0`、`visibility='public'`，本次 `rangeStartAt=1798270380000`、`rangeEndAt=1804875180000`
- **WHEN** 查询候选来源
- **THEN** S 被纳入候选来源

#### Scenario: 区间边界包含规则

- **GIVEN** 公开来源 A `updated_at=1798270380000`、`wiki_dirty=0`；公开来源 B `updated_at=1798270380001`、`wiki_dirty=0`；公开来源 C `updated_at=1804875180000`、`wiki_dirty=0`；公开来源 D `updated_at=1804875180001`、`wiki_dirty=0`；本次 `rangeStartAt=1798270380000`、`rangeEndAt=1804875180000`
- **WHEN** 查询候选来源
- **THEN** 候选来源包含 B 与 C，不包含 A 与 D

#### Scenario: 非公开来源被排除

- **GIVEN** 来源 S `visibility='owner'`、`wiki_dirty=1`、`updated_at=1800000000000`
- **WHEN** 查询候选来源
- **THEN** S 不出现在候选来源中

#### Scenario: 排序规则稳定

- **GIVEN** 公开来源 A `updated_at=1800000000000`、`id='source-b'`；公开来源 B `updated_at=1800000000000`、`id='source-a'`；公开来源 C `updated_at=1799000000000`、`id='source-c'`
- **WHEN** 查询候选来源
- **THEN** 返回顺序为 C、B、A

### Requirement: 整范围分批编译且失败不推进范围

当候选来源非空时，系统 SHALL 按候选排序分片，每片最多 30 条，循环处理全部分片直至所有候选来源完成规划与写作；每次规划 MUST 以「数据库已发布页面与本轮已生成草稿页面」作为页面索引。同一 `slug` 跨分片出现时 MUST 合并为单个页面草稿：标题、摘要、主题取最新草稿，正文取最新完整草稿，`citations` 取并集，切片按最终正文重新生成。所有分片成功后，系统 SHALL 在单个数据库事务中发布全部页面、按 `canClearWikiDirty` 规则清除候选来源的 `wiki_dirty`、将运行记录更新为 `succeeded` 并保留创建时记录的范围。任一阶段抛出 LLM 未配置、鉴权失败、欠费、服务不可用、请求超时、非法 JSON 响应或数据库错误时，系统 MUST 将运行记录更新为 `failed` 并保存错误信息；页面 MUST NOT 发布、来源 `wiki_dirty` MUST NOT 清除、下次编译起点 MUST NOT 前移，失败期间新增或更新的来源 MUST 被下一次编译覆盖。

#### Scenario: 多分片全覆盖并单次发布

- **GIVEN** 候选来源共 65 条，按排序为 S1 至 S65；LLM 与数据库写入全部成功
- **WHEN** 执行编译
- **THEN** 规划与写作按 S1 至 S30、S31 至 S60、S61 至 S65 三片执行，全部 65 条来源均进入页面草稿，`applyWikiCompile` 调用一次，运行记录 `status='succeeded'` 且保留创建时的 `range_start_at` 与 `range_end_at`

#### Scenario: LLM 鉴权失败不推进范围

- **GIVEN** 上次成功运行记录 `range_end_at=1804875180000`，本周新增来源 S 的 `updated_at=1810000000000`；DeepSeek 返回 HTTP 401
- **WHEN** 在本周快照时间 `1811480000000` 执行编译
- **THEN** 运行记录更新为 `failed` 且 `error_message` 包含失败原因，页面与来源 `wiki_dirty` 保持不变，下一次编译的 `range_start_at` 仍为 `1804875180000` 且候选来源仍包含 S

#### Scenario: LLM 欠费或服务不可用失败

- **GIVEN** 上次成功运行记录 `range_end_at=1804875180000`，未来一周内新增三条来源；DeepSeek 返回 HTTP 402 或 HTTP 503
- **WHEN** 连续两周执行每周编译且两次均失败
- **THEN** 两次运行记录均为 `failed`，第三次编译的 `range_start_at` 仍为 `1804875180000`，三条来源全部进入候选来源

#### Scenario: 多分片中途失败不发布

- **GIVEN** 候选来源共 65 条；第二片写作时 DeepSeek 请求超时
- **WHEN** 执行编译
- **THEN** 运行记录为 `failed`，`applyWikiCompile` 不执行，已生成的第一片草稿不落库，全部 65 条来源 `wiki_dirty` 保持原值，下一次编译起点不推进

#### Scenario: 同 slug 跨分片合并为单页面

- **GIVEN** 第一片生成 `slug='skills'` 的草稿正文包含 `[来源:source-1]`，第二片同一 `slug='skills'` 的草稿正文包含 `[来源:source-2]`
- **WHEN** 执行编译并发布
- **THEN** 数据库只生成或更新一条 `slug='skills'` 的 Wiki 页面，正文包含 `[来源:source-1]` 与 `[来源:source-2]`，`citations` 同时包含 `source-1` 与 `source-2`，切片按合并后的正文重新生成

#### Scenario: 编译期间来源被更新时不清脏标记

- **GIVEN** 来源 S 在候选查询时 `updated_at=1810000000000`，在发布事务前被更新为 `updated_at=1810500000000`
- **WHEN** 发布事务清除脏标记
- **THEN** S 的 `wiki_dirty` 保持 1，且 S 在下次编译中仍作为候选来源被包含

#### Scenario: LLM 返回非法 JSON 与未配置

- **GIVEN** 候选来源非空，DeepSeek 返回非 JSON 内容或服务端未配置 `DEEPSEEK_API_KEY`
- **WHEN** 执行编译
- **THEN** 运行记录更新为 `failed`，错误信息被保存并截断至 1000 字符，页面不发布，范围不推进

### Requirement: 无候选来源时跳过并推进范围

当候选来源为空时，系统 SHALL 创建并完成一条 `status='skipped'` 的运行记录，保存本次 `range_start_at` 与 `range_end_at`；该次运行 MUST NOT 调用 DeepSeek、MUST NOT 写入页面、MUST NOT 修改来源脏标记。该 `skipped` 记录 SHALL 作为下一次编译起点基准。

#### Scenario: 空范围跳过并作为下次基准

- **GIVEN** 上次成功运行 `range_end_at=1804875180000`，当前没有 `wiki_dirty=1` 的来源且 `updated_at` 落在 `(1804875180000, 1811480000000]` 的公开来源不存在
- **WHEN** 在时间 `1811480000000` 执行编译
- **THEN** 生成一条 `status='skipped'` 运行记录 `range_start_at=1804875180000`、`range_end_at=1811480000000`，DeepSeek 调用次数为 0，下一次编译起点为 `1811480000000`

#### Scenario: 跳过范围终点之后的新来源进入下次

- **GIVEN** 上条 `skipped` 记录 `range_end_at=1811480000000`；来源 S `updated_at=1811480000001`、`wiki_dirty=0`、`visibility='public'`
- **WHEN** 下一次编译执行
- **THEN** 新运行 `range_start_at=1811480000000` 且候选来源包含 S

### Requirement: 旧库兼容迁移与视图字段

`applyAiSchema` SHALL 幂等检查 `wiki_compile_run` 的 `range_start_at` 与 `range_end_at` 列，缺失时 MUST 执行 `ALTER TABLE wiki_compile_run ADD COLUMN`，列类型为 `INTEGER NOT NULL DEFAULT 0`。既有运行记录的两列值 MUST 为 0 且不触发迁移失败。`WikiCompileRunView` MUST 为每条运行记录返回非负整数 `rangeStartAt` 与 `rangeEndAt`。

#### Scenario: 旧数据库升级

- **GIVEN** 已有 SQLite 数据库的 `wiki_compile_run` 表不存在 `range_start_at` 与 `range_end_at` 列，且存在一条旧 `succeeded` 记录
- **WHEN** 应用启动并执行 `applyAiSchema`
- **THEN** 表新增两列，旧记录 `range_start_at=0` 且 `range_end_at=0`，旧记录其他字段保持不变

#### Scenario: 迁移重复执行幂等

- **GIVEN** 数据库已包含 `range_start_at` 与 `range_end_at` 列
- **WHEN** 再次执行 `applyAiSchema`
- **THEN** 迁移不报错且不重复添加列

#### Scenario: 运行记录视图返回范围字段

- **GIVEN** 一条运行记录 `range_start_at=1804875180000`、`range_end_at=1811480000000`
- **WHEN** 通过 `getWikiCompileRun` 或 `POST /api/knowledge/wiki/compile` 返回运行记录
- **THEN** 返回对象包含 `rangeStartAt=1804875180000` 与 `rangeEndAt=1811480000000`
