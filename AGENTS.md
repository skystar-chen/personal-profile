# AGENTS.md

面向 AI 编码助手的项目规范。**开始任何任务前，先阅读 [`docs/index.md`](docs/index.md) 中的规范摘要**，并在任务命中对应触发场景时展开阅读具体 rule / memory 详情。

- [docs/index.md](docs/index.md)：规范入口 —— rules（正式规范，优先级高）与 memories（踩坑经验，计数 ≥ 5 次自动升级为 rule）
- 维护新经验/新规范时，遵循 [RULE-004 文档维护协议](docs/rules/RULE-004-doc-maintenance-protocol.md)

## 项目速览

- 技术栈：React 19 + TypeScript 6 + Vite 8 + Ant Design 6 + UnoCSS + React Router 7 + Zustand + ahooks；Node >= 22.22.1（.nvmrc 锁定具体版本）；pnpm
- 常用命令：`pnpm dev` / `build` / `typecheck` / `lint` / `lint:style` / `format`
- 提交：Commitlint Angular 规范；husky pre-commit / commit-msg / pre-push；CI 见 `.github/workflows/ci.yml`
