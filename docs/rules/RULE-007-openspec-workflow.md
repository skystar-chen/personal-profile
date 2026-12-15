# RULE-007: 需求开发采用 OpenSpec 流程

> 来源: 主动申明（用户工作流要求） | 优先级: 高
>
> **触发场景**: 新功能开发、迁移、重构类需求开始前必读；bug 修复与文档微调可不走此流程。
>
> **TL;DR**: 需求开发一律走 OpenSpec：`openspec new change` → proposal → specs → design → tasks → 按 tasks 实现 → `openspec validate` → `openspec archive`。工具与规范详情见技能文件，本 rule 只约定「必须走」与关键约束。

## 详细规范

### 定制 schema：pp-spec-driven

- 项目默认 schema 为 `pp-spec-driven`（位于 `openspec/schemas/pp-spec-driven/`，由 spec-driven fork 定制），所有硬性约束已注入各 artifact 的 instruction
- 四条硬性约束：
  1. **强制先读 AGENTS.md**：任何 artifact 工作开始前，必须先读 AGENTS.md 并按其引导读 docs/index.md 摘要（RULE-005）
  2. **变更命名规则**：页面级需求以 `page-` 开头（如 `page-user-detail`）；公用级需求（组件/工具/类型/配置等公用资产）以 `common-{category}-` 开头（如 `common-component-table`，category 为 kebab-case）；归属不明确时先询问用户，不得擅自命名。**同一规则约束 capability（spec）命名**：proposal 的 Capabilities 与 `specs/<capability-path>/` 路径、归档后 `openspec/specs/` 下的目录名，都必须带 `page-` / `common-{category}-` 前缀（如 `common-server-runtime`）
  3. **禁止模糊描述**：所有 artifact 中禁止「等」「等等」「...」「……」「之类」「相关」等开放式表述；需求、影响面、任务必须逐项枚举完整，无法枚举时拆条目或向用户澄清
  4. **归档后删除变更目录**：`openspec archive` 成功后，必须删除 `openspec/changes` 整个目录（含 archive 子目录）——delta specs 已合并进 openspec/specs，变更目录不保留；删除前向用户说明

### 流程约定

1. **需求确认后第一步**：`openspec new change <name>` 创建变更目录（默认 `pp-spec-driven` schema），命名遵守上述规则
2. 按 artifact 顺序推进：`proposal.md`（为什么改、改什么）→ `specs/`（需求 + Given/When/Then 场景）→ `design.md`（技术方案）→ `tasks.md`（实现清单）
3. **强制停顿点 ①（apply 闸门）**：tasks 全部完成后必须停下，向用户展示任务清单与变更摘要；**未经用户明确确认，不得开始实施任何代码变更**
4. 实现阶段严格按 `tasks.md` 执行，完成一项勾一项
5. **强制停顿点 ②（archive 闸门）**：实现完成后 `openspec validate <name> --json` 通过 + `pnpm typecheck / lint / build` 全绿，向用户汇报验证结果；**未经用户明确确认，不得归档**
6. 用户确认后执行 `openspec archive <name> --yes`，delta specs 自动合并进 `openspec/specs/`，随后按硬性约束第 4 条删除 `openspec/changes` 目录

### 适用范围

- 适用：新功能、页面/接口开发、迁移、架构调整
- 不适用：bug 修复、文案/样式微调、纯文档变更（可直接改，但涉及规范仍按 RULE-004 沉淀）

### 与其它 rule 的衔接

- OpenSpec 的项目上下文与 per-artifact 规则配置在 `openspec/config.yaml`（与本 rule 保持一致）
- apply 阶段仍受 RULE-006 约束：未经用户同意不得 git add / commit
- 变更涉及 Footer 备案信息（RULE-001）、依赖架构（RULE-002）、提交与 CI（RULE-003）时，proposal/design 中必须显式提及

## 工具参考

- CLI：`@fission-ai/openspec` 已作为根 devDependencies 依赖入库（v2.4.1），其它机器 clone 后执行 `pnpm install` 即可用 `pnpm exec openspec`（或全局 `npm i -g @fission-ai/openspec`）
- Skills：随仓库走，位于 `.agents/skills/openspec*`（通用 agent 目标）与 `.claude/skills/openspec*`（Claude Code 目标），`openspec/config.yaml` 已声明 `skillsScope: project`；新机器无需重新 init
- 项目配置：schema（`pp-spec-driven`）、context、rules、operations 闸门 guidance 全部在 `openspec/config.yaml` 与 `openspec/schemas/pp-spec-driven/`，均为仓库内文件
- 常用命令与 spec 格式详见 OpenSpec 技能说明（`pnpm exec openspec --help`）
