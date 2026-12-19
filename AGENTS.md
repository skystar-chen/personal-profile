# AGENTS.md

面向 AI 编码助手的项目规范。**任何任务开始前（包括只读问答），第一步必须先阅读 [`docs/index.md`](docs/index.md) 中的规范摘要——这是强制约定（RULE-005），不得跳过**，并在任务命中对应触发场景时展开阅读具体 rule / memory 详情。

- [docs/index.md](docs/index.md)：规范入口 —— rules（正式规范，优先级高）与 memories（踩坑经验，计数 ≥ 5 次自动升级为 rule）
- 维护新经验/新规范时，遵循 [RULE-004 文档维护协议](docs/rules/RULE-004-doc-maintenance-protocol.md)

## 项目速览

- 架构：pnpm workspace monorepo —— `apps/web`（前端）、`apps/server`（NestJS + DDD 后端）、`packages/shared`（前后端共享类型）；另有 `openspec/`（spec 驱动开发，见 RULE-007）
- 前端技术栈：React 19 + TypeScript 6 + Vite 8 + Ant Design 6 + UnoCSS + React Router 7 + Zustand + ahooks
- 后端技术栈：NestJS 12 + DDD 四层（domain / application / infrastructure / interfaces）；domain 层保持零框架依赖
- Node 24.18.0（`.nvmrc` / `.node-version` / `edgeone.json` 三处锁定；`package.json#engines` 下限 ≥ 22.22.1；改版本前须确认是腾讯 EdgeOne 预装版本之一，见 MEM-004）；pnpm workspace（`pnpm-workspace.yaml` 同时承载 onlyBuiltDependencies / supportedArchitectures 配置）
- 常用命令：`pnpm dev`（前后端并行）/ `dev:web` / `dev:server` / `build` / `typecheck` / `lint` / `lint:style` / `format`；单包内用 `pnpm --filter @personal-profile/web <script>`
- 提交：Commitlint Angular 规范；husky pre-commit / commit-msg / pre-push；CI 见 `.github/workflows/ci.yml`
