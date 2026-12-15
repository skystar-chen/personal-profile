# RULE-003: Git 提交与 CI 约定

> 来源: 主动申明（工程化约定） | 优先级: 高
>
> **触发场景**: 提交代码、触发 CI、修改工程化配置时必读。
>
> **TL;DR**: Angular 提交规范 15 类 type；husky 三钩子；CI 六步校验；lockfile 随代码提交。

## 详细规范

### Git 提交

- 遵循 Commitlint Angular 规范（`commitlint.config.mjs`）
- type 限定 15 类：`feat/fix/docs/style/refactor/perf/test/chore/revert/build/ci/types/wip/merge`
- 格式示例：`feat: 新增关于页面`、`fix: 修复移动端导航溢出`

### Git 钩子（husky，勿绕过）

| 钩子       | 行为                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------- |
| pre-commit | check-node → lint-staged（prettier + lint 自动修复暂存文件）→ typecheck → `git diff --check` |
| commit-msg | commitlint 校验提交消息                                                                      |
| pre-push   | check-node → 完整构建                                                                        |

### CI（GitHub Actions）

`.github/workflows/ci.yml`，push/PR 到 main 触发，四个 job 并行（2026-12-15 重构，见 openspec common-ci-pipeline spec）：

- `changes`：dorny/paths-filter@v3 探测变更路径，输出 web / server 布尔值
- `lint`（无条件）：`pnpm install --frozen-lockfile` → `check-node` → `pnpm lint` → `pnpm format:check`
- `web`（命中 web 范围时）：shared 构建 → web typecheck → `pnpm lint:style` → web build
- `server`（命中 server 范围时）：shared 构建 → server typecheck → server build → 冒烟测试（启动 dist/main.js，断言 /api/health 与 /api/profile 返回 200）

web/server 范围均包含根级配置：pnpm-lock.yaml、package.json、pnpm-workspace.yaml、.nvmrc、.npmrc、.prettierrc.json

### 关联约束

- lockfile 变更必须随代码提交（见 RULE-002）
- 代码合入前本地应先跑一遍与 CI 相同的检查链
