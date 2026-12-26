# MEM-012: DeepSeek reasoning 模型 max_tokens 包含推理 token，JSON 输出易被截断

> 踩坑次数: 1 | 状态: 待观察
>
> **TL;DR**: 默认主模型 `deepseek-flash` 的 `max_tokens` 同时限制 `reasoning_tokens` 与正文输出。`DeepSeekClient.completeJson` 原先固定 `max_tokens=2000` 且不检查 `finish_reason`，图谱抽取在 700 字切片上出现 `finish_reason=length`，返回空内容或半截 JSON，`JSON.parse` 报错后任务重试 5 次变为 `failed`。修复需检测 `finish_reason`、对截断与非法 JSON 提升预算有限重试，并给图谱提示词加输出规模上限。

## 踩坑记录

### 第 1 次 — 2026-12-27 01:50 左右（线上日志排查）

- **现象**: 服务器 `docker logs` 显示 `[ingest-worker] 任务 graph 第 1 至 5 次执行失败: 图谱抽取失败: Expected ',' or ']' after array element in JSON at position 1947/3157/2603/3053`；任务达到 5 次上限后 `status=failed`，来源 `ingest_status` 停在 `embedded`，知识图谱缺失。
- **根因**: `DeepSeekClient.completeText` 默认 `max_tokens=2000`，只读取 `choices[0].message.content`，不读取 `finish_reason`；`deepseek-flash` 返回 `completion_tokens=2000` 时其中 `reasoning_tokens` 可占满 2000，正文为空或仅剩半截 JSON。用 6 个本地简历切片按相同参数实测：4 个 `finish_reason=length`（2 个空内容、2 个在 2271 与 3121 字符处截断），1 个正常空结果，1 个正常；线上日志的报错位置与实测截断位置一致。`runGraphJob` 任一 All切片抛错即终止整个来源图谱任务，`failed` 任务重启后不会自动恢复。
- **处理**:
  1. `DeepSeekClient` 新增 `AiOutputTruncatedError`，读取 `finish_reason`；`completeJson` 遇到截断或非法 JSON 时把 `max_tokens` 翻倍重试，最高 8000，最多 3 次尝试，耗尽后抛出包含截断或非法 JSON 原因的错误。
  2. 图谱提示词限制实体最多 10 个、关系最多 10 条、每个实体别名最多 2 个、实体摘要与关系描述各不超过 40 字；`extractGraphForChunk` 传入 `maxTokens=4000`、`timeoutMs=90000`。
  3. `runGraphJob` 按切片捕获异常并继续其余切片，全部切片失败才抛出错误触发退避重试，至少一个切片成功时将来源标记为 `ready`。
  4. 新增 `deepseek.client.spec.ts` 截断与非法 JSON 用例、`ingest-worker.service.spec.ts` 参数与容错用例；真实调用验证此前截断的切片 0 与切片 4 均一次成功，分别输出 10 个实体与 9 条关系、10 个实体与 7 条关系。
- **备注**: 复核线上日志后，需把历史 `type='graph' AND status='failed'` 的 `ingest_job` 手动重置为 `pending`、`attempts=0`、`next_run_at=当前毫秒`、`error_message=NULL`，由后台工作线程补建图谱。

## 教训

1. 带 reasoning 的模型开启 `response_format=json_object` 时，`max_tokens` 预算必须覆盖推理 token 与正文 token，且 JSON 调用必须检查 `finish_reason=length`，不能假定返回内容完整。
2. 批量任务的子项失败应逐项隔离并保留其他子项结果，单个子项失败不应让整个来源的图谱任务进入不可恢复的 `failed` 状态。
