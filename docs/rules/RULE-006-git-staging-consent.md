# RULE-006: Git 暂存区操作需用户同意

> 来源: 主动申明（用户工作流要求） | 优先级: 高
>
> **触发场景**: 执行任何会写入 Git 暂存区（index）或产生提交的操作时必读。
>
> **TL;DR**: 未经用户明确同意，禁止 `git add` / `git add -A` / `git commit -a` 等一切写入暂存区的操作；修改文件本身不受限制。

## 详细规范

### 允许的操作（无需确认）

- 修改、新建、删除工作区文件（不触及 index）
- `git status` / `git diff` / `git log` 等只读命令

### 禁止的操作（必须先征得用户明确同意）

- `git add`、`git add -A`、`git add .`、`git add -p` 等一切暂存操作
- `git commit -a`、`git commit --amend` 等隐式暂存并提交的操作
- `git stash`（会改动工作区与暂存区状态）
- 任何 `git reset` / `git checkout --` 等破坏性操作同样需先警告并确认
- `git rm --cached`（写入 index，按 untrack 目的单独授权）

### 已知陷阱：lint-staged 会自动暂存

任何 lint-staged 运行（包括 `--diff` 模式）都会把执行过任务的文件自动放回暂存区（"Staging changes from tasks"）。**验证 lint-staged 覆盖范围时禁止直接运行它**：改用核对 lint-staged 配置 glob 与目标文件类型，或在用户知情且同意暂存副作用的前提下进行（2026-12-15 实测踩中）。

### 执行方式

- 需要暂存 / 提交时，先向用户说明「将要暂存哪些变更、建议的提交信息」，得到明确同意后再执行
- 用户同意仅对当次操作有效，下次操作需再次确认
- 本规则与用户全局记忆中的同名规则一致，适用于所有 agent、所有项目
