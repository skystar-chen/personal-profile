# RULE-004: 文档维护协议

> 来源: 主动申明（用户工作流要求） | 优先级: 高
>
> **触发场景**: 每次 AI 助手产生新的踩坑经验、或需要沉淀新规范时必读。
>
> **TL;DR**: 踩坑 → memories 计数累加；计数 ≥ 5 → 升级为 rule；主动申明的规范直接进 rules。

## 详细规范

本项目的知识沉淀采用「memories 计数 → rules 升级」机制：

### memories（踩坑经验）

- 位置：`docs/memories/MEM-xxx-*.md`，**每个踩坑主题一个文件**
- 每个文件头部维护 `踩坑次数: N` 计数字段，**每踩一次 +1，累加记录**
- 每次踩坑后在文件中追加一条带日期的记录（简述现象、根因、处理）
- **当踩坑次数超过 5 次时，必须将该 memory 升级为 rule**：
  1. 新建 `docs/rules/RULE-xxx-*.md`（来源标注「MEM-xxx 固化」）
  2. 在 `docs/index.md` 中将对应条目从 memories 表移入 rules 表
  3. 原 memory 文件保留（保留历史记录），头部标注「已升级为 RULE-xxx」

### rules（正式规范）

- 来源两类：memories 升级、用户主动申明
- **重要程度高于 memories**：冲突时以 rules 为准
- 命名 `docs/rules/RULE-xxx-*.md`，编号递增

### 文档形态要求（披露型渐进式）

- 所有文档遵循「摘要先行、按需展开」：
  - `AGENTS.md` 只做入口引导（一两行）
  - `docs/index.md` 只放表格摘要 + 维护协议
  - rules / memories 每篇头部有 TL;DR，正文才是细节
- AI 助手工作流：每次先读 `AGENTS.md` → 摘要表 → 仅在任务命中触发场景时才读对应文件全文，节省上下文
