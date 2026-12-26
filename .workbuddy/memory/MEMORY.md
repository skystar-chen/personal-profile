# 项目长期记忆

## 强制规则：Git 暂存需用户同意

- 未经用户明确同意，禁止 `git add` / `git add -A` 等一切写入暂存区的操作；修改文件可以，暂存和提交必须先问用户。
- 本项目正式规范位置：docs/rules/RULE-006-git-staging-consent.md（docs 内为唯一权威来源，此处仅作指针）。
- 同名规则亦记录于用户全局 MEMORY.md（跨项目，适用于所有项目）。

## 任务开始前必读项目规范（RULE-005，最高优先级）

- 任何任务第一步：读 AGENTS.md → docs/index.md 摘要表；命中触发场景再展开全文。
- 新规范/新踩坑必须按 RULE-004 沉淀到 docs/rules 或 docs/memories 并登记索引表，不得只写入 WorkBuddy 私有记忆。

## 强制规范：前端样式优先 UnoCSS

- 新增组件或修改样式优先写 UnoCSS 原子类 / 属性化写法 / `uno.config.ts` shortcuts（主题色用 `sky-*`）；禁止为单个组件新增独立 `.css` 文件，也禁止往 `pages/index/index.css`、`pages/profile/index.css` 追加新组件样式。
- 仅复杂伪元素、keyframes、`@supports`、第三方覆盖等 UnoCSS 无法表达的场景可在组件同级独立 CSS 中写，并注释原因。
- 正式规范见 docs/rules/RULE-008-prefer-unocss-over-css-files.md。

## 强制规范：备案信息保留

- 任何涉及页面底部（Footer）的变更，**必须保留备案信息内容**：ICP 备案「赣ICP备2026009725号-1」（链接 https://beian.miit.gov.cn/#/Integrated/index）与公安备案「赣公网安备36073202360998号」（链接 https://beian.mps.gov.cn/#/query/webSearch?code=36073202360998）及公安备案徽标（src/assets/police_logo.png）。
- 样式、布局、位置可自由调整，但备案号文本、对应跳转链接、公安备案图标均不可删除或修改。
- 当前位置：apps/web/src/pages/home/components/Footer/index.tsx 底部（monorepo 迁移后）；此规范同时记录于用户全局 MEMORY.md，适用于用户所有网站项目。

## 项目方向

- 2026-12-13：项目由「company-profile（公司介绍脚手架）」改名为「personal-profile」，定位改为个人简介网站。
- 注意：目录文件夹名曾是 `E:\github_projects\company-profile`，仅项目内名称已改。用户后续想做成个人简介网站。
- 2026-12-15：迁移为 pnpm workspace monorepo 并新增 NestJS 后端（用户确认采用方案 A）：`apps/web`（前端整体迁入）、`apps/server`（NestJS 12 + DDD 四层）、`packages/shared`（共享类型，CJS 编译产物，server 已消费、web 待接入）。根 package.json 只留编排脚本与工程化配置；原 `pnpm` 字段配置（onlyBuiltDependencies / supportedArchitectures）迁移到 pnpm-workspace.yaml（新版 pnpm 不再读取 package.json 内 pnpm 字段）。
- 2026-12-22：AI 知识库 + 长期记忆 Agent 已按 OpenSpec change `common-ai-knowledge-agent` 在分支 `feat/ai-knowledge-agent` 实施完成（73 项任务，待归档）。`/` 为 AI 对话页，`/profile` 为个人简介页；生产 AI/认证/媒体直连 `https://api.skystarchen.cn/api`（CORS 凭证 + HttpOnly `pp_session`），`/api/profile` 保持 EdgeOne 同源 GET 代理；新建 `data/ai.db`（sqlite-vec + FTS5 RRF + 轻量图谱 + DeepSeek Wiki），Embedding 用服务器 Ollama `bge-m3`（4 核 4GB）；上传单文件 ≤100MB、批量 ≤5；游客纯文本、IndexedDB 本地历史、服务端门禁固定回复「只能沟通与我有关的内容哟~」；本人录入默认公开，首版图片/音视频只做元数据索引与播放。部署需在服务器配置 `apps/server/.env`、拉取 `bge-m3` 并更新 Nginx（SSE 关闭缓冲 + 110m 上传，见 README）；未执行 git add/commit。

## 技术栈

- 前端：React 19 + TypeScript 6 + Vite 8 + Ant Design 6 + UnoCSS + React Router 7 + Zustand + ahooks
- 后端：NestJS 12 + DDD 四层（domain/application/infrastructure/interfaces），domain 层零框架依赖，仓储端口用 Symbol 令牌注入，当前为内存实现（待接 Prisma/TypeORM）
- 共享：packages/shared 纯类型包，禁止运行时依赖
- Node >= 22.22.1（.nvmrc 锁定），pnpm workspace（10.6.5）
- 后端示例模块：modules/profile，接口 GET /api/profile（冒烟测试已通过）

## 踩坑记录

- 2026-12-15：monorepo 迁移后 ESLint 扁平配置的 ignores 里 `dist/` 只匹配根级目录，会漏掉 `apps/*/dist`，压缩产物被扫出 6000+ 错误；需用 `**/dist/`。同理根目录遗留旧 `dist/` 构建产物要清理。
- 2026-12-15：根 package.json 无 `"type": "module"` 时，ESLint 的 ESM eslint.config.js 会触发 MODULE_TYPELESS 警告；根目录补上即可（各子包有自己的 type 不受影响）。
