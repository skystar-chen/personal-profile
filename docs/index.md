# docs/index.md

> 本目录是面向 AI 编码助手的知识库，采用**披露型渐进式文档**：先读本页摘要表，仅在任务命中对应触发场景时才展开阅读具体文件，节省上下文。
>
> **重要程度**: rules > memories。冲突时以 rules 为准。

## Rules（正式规范，优先级高）

来源：memories 升级（踩坑 ≥ 5 次）或用户主动申明。**必须遵守。**

| 编号     | 规范             | TL;DR                                                                                                 | 触发场景                                      | 详情                                               |
| -------- | ---------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------- |
| RULE-001 | 备案信息保留     | 备案号/链接/公安徽标内容不可动，样式可调；Footer 另须保留品牌名「星星之火」与指定版权行               | 改 Footer、改版、重构页面                     | [查看](rules/RULE-001-beian-info-retention.md)     |
| RULE-002 | 依赖平台架构配置 | supportedArchitectures 用 `["current","linux"]`；禁 overrides 映射与绑定直接依赖；lockfile 随代码提交 | 改 package.json/.npmrc/lockfile、升级原生依赖 | [查看](rules/RULE-002-dependency-arch-config.md)   |
| RULE-003 | Git 提交与 CI    | Angular 15 类 type；husky 三钩子；CI 六步校验                                                         | 提交代码、动工程化配置                        | [查看](rules/RULE-003-git-commit-and-ci.md)        |
| RULE-004 | 文档维护协议     | 踩坑→memories 计数；≥5 次升级 rule；主动申明直接进 rules                                              | 新增踩坑记录、沉淀规范                        | [查看](rules/RULE-004-doc-maintenance-protocol.md) |
| RULE-005 | 任务前必读规范   | 任何任务第一步 = 读 AGENTS.md → docs/index.md 摘要表；新经验必须沉淀到 docs/，不得只存私有记忆          | 任何任务开始前（无一例外）                    | [查看](rules/RULE-005-task-start-read-spec.md)     |
| RULE-006 | 暂存需用户同意   | 未经明确同意禁止 git add / commit -a 等写入暂存区的操作；修改工作区文件不受限                           | git add / stash / 提交类操作                  | [查看](rules/RULE-006-git-staging-consent.md)      |
| RULE-007 | OpenSpec 开发流程 | 新功能/迁移/重构一律走 openspec change 流程（proposal→specs→design→tasks→validate→archive）             | 需求开发、迁移、重构开始前                    | [查看](rules/RULE-007-openspec-workflow.md)        |
| RULE-008 | 样式优先 UnoCSS  | 前端样式优先写 UnoCSS 原子类/属性化/shortcuts；禁止新增独立组件 CSS 或往整页大 CSS 追加新样式           | 新增组件、改样式、调页面布局                  | [查看](rules/RULE-008-prefer-unocss-over-css-files.md) |

## Memories（踩坑经验，计数递增）

每篇头部维护踩坑计数，每踩一次 +1；**计数超过 5 次自动升级为 rule**（见 RULE-004）。

| 编号    | 主题                              | 踩坑次数 | 状态              | TL;DR                                                                                       | 详情                                                                 |
| ------- | --------------------------------- | -------- | ----------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| MEM-001 | pnpm 平台配置弄坏原生绑定         | 2        | 已固化为 RULE-002 | 只写 `["linux"]` 或 overrides 会让 Windows dev 起不来                                       | [查看](memories/MEM-001-pnpm-arch-config-breaks-native-bindings.md)  |
| MEM-002 | ESLint 10 与 import 插件不兼容    | 1        | 待观察            | eslint-plugin-import 在 ESLint 10 下崩溃，锁定 v9                                           | [查看](memories/MEM-002-eslint10-incompatible-with-import-plugin.md) |
| MEM-003 | tsc -b --noEmit 报 TS6310         | 1        | 待观察            | composite 引用下禁用 `--noEmit`，typecheck 用 `tsc -b`                                      | [查看](memories/MEM-003-tsc-build-noemit-conflict.md)                |
| MEM-004 | Node 版本文件滞后于工具链 engines | 2        | 待观察            | 升级工具链后同步 .nvmrc/.node-version/engines，否则 CI 安装期报 ERR_PNPM_UNSUPPORTED_ENGINE；部署平台须选其预装 Node 版本（EdgeOne 非预装会 Build error） | [查看](memories/MEM-004-node-version-files-lag-toolchain-engines.md) |
| MEM-005 | monorepo 迁移搬丢 devDependencies | 1        | 待观察            | 手工重写 package.json 漏搬 commitlint 依赖，commit-msg 钩子失效；迁移后须核对原清单并实际触发钩子 | [查看](memories/MEM-005-monorepo-migration-drops-devdependencies.md) |
| MEM-006 | shared 包 dist 过期导致 TS2305    | 1        | 待观察            | `git pull` 更新 packages/shared/src 后须 `pnpm --filter @personal-profile/shared build`，否则引用方报 no exported member | [查看](memories/MEM-006-shared-dist-stale-after-pull.md) |
| MEM-007 | framer height 动画回滚滚动       | 1        | 待观察            | `height: 0 ↔ auto` 测量会 `scrollTo(0, suspendedScrollY)` 抵消同次交互的平滑滚动；折叠动画改用 CSS grid `0fr→1fr` | [查看](memories/MEM-007-framer-height-animation-resets-scroll.md) |
| MEM-008 | Vite dev 消费 shared CJS 运行时常量 | 1        | 待观察            | web 运行时 import shared 常量时需在 `vite.config.ts` 配置 `optimizeDeps.include: ['@personal-profile/shared']`，否则开发环境白屏报 no exported member | [查看](memories/MEM-008-vite-dev-shared-cjs-runtime-export-missing.md) |
| MEM-009 | React Hooks lint 禁止 effect 内同步 setState | 1 | 待观察 | `react-hooks/set-state-in-effect` 报错；缓存/loading 状态改渲染期派生，effect 只在异步回调 setState | [查看](memories/MEM-009-react-hooks-no-sync-set-state-in-effect.md) |
| MEM-010 | ReactMarkdown 内联 components 重挂 | 1 | 待观察 | `components` 每次渲染新建内联组件会卸载重挂，媒体暂停重载/滚动抖动；`useMemo` 稳定映射 + `memo`/`useCallback` | [查看](memories/MEM-010-react-markdown-inline-components-remount-on-rerender.md) |
| MEM-011 | Node 24 自定义 lookup 需支持 all=true | 1 | 待观察 | `autoSelectFamily` 以 `options.all=true` 调用 lookup 并期待地址数组；只回单地址会报 `ERR_INVALID_IP_ADDRESS: Invalid IP address: undefined`，`fetch_url` 全部失败 | [查看](memories/MEM-011-node24-lookup-all-autoselectfamily.md) |
| MEM-012 | DeepSeek reasoning 模型 max_tokens 含推理 token | 1 | 待观察 | `deepseek-flash` 的 `max_tokens` 覆盖推理与正文；JSON 调用需检查 `finish_reason=length` 并提升预算有限重试，图谱提示词需限制实体与关系数量 | [查看](memories/MEM-012-deepseek-reasoning-min-tokens-json-truncation.md) |

## 维护协议（简要）

1. **新踩坑**：找到对应主题的 MEM 文件（没有则新建），计数 +1 并追加带日期的记录
2. **计数 > 5**：升级为 RULE-xxx，更新本页表格，原 MEM 保留并标注状态
3. **主动申明规范**：直接新建 RULE 文件并登记本页
4. 每次增删 rules/memories 后同步更新本页摘要表
5. 完整协议见 [RULE-004](rules/RULE-004-doc-maintenance-protocol.md)
