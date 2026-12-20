# Personal Profile

个人简介网站 —— pnpm workspace monorepo，前端 React 19 + Vite，后端 NestJS 12（DDD 分层），共享类型包贯通前后端。

## 项目结构

```
personal-profile/
├── apps/
│   ├── web/                  # 前端（@personal-profile/web）
│   │   └── src/
│   │       ├── main.tsx      # 入口
│   │       ├── App.tsx       # 路由（BrowserRouter）
│   │       ├── pages/home/   # 首页
│   │       └── store/        # Zustand stores
│   └── server/               # 后端（@personal-profile/server），NestJS + DDD 四层
│       └── src/
│           ├── modules/<module>/
│           │   ├── domain/          # 实体、仓储端口（零框架依赖）
│           │   ├── application/     # 用例层（UseCase）
│           │   ├── infrastructure/  # 仓储实现、外部适配器
│           │   └── interfaces/      # Controller / DTO
│           ├── common/              # 全局过滤器等横切组件
│           ├── modules/health/      # 健康检查
│           └── main.ts
├── packages/
│   └── shared/               # 前后端共享类型（@personal-profile/shared，纯类型无运行时依赖）
├── openspec/                 # OpenSpec 需求驱动开发（specs/ 为系统行为唯一事实来源）
├── docs/                     # 项目规范（AGENTS.md → docs/index.md 为入口）
└── .github/workflows/ci.yml  # CI：lint + web/server 双 job 并行（paths-filter 门控）+ server 冒烟
```

## 技术栈

| 层     | 技术                                                                                                                                                                 |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 前端   | React 19 / TypeScript 6 / Vite 8 / Ant Design 6 / UnoCSS / React Router 7 / Zustand / ahooks                                                                         |
| 后端   | NestJS 12 / @nestjs/config（环境变量）/ class-validator + ValidationPipe / nestjs-pino（结构化日志）                                                                 |
| 共享   | packages/shared（纯类型包）                                                                                                                                          |
| 工具链 | Node 24.18.0（.nvmrc 锁定；下限 ≥ 22.22.1，需为 EdgeOne 预装版本）/ pnpm 10 / ESLint flat config / Stylelint / Prettier / Husky + lint-staged / Commitlint (Angular) |

## 快速开始

```bash
# 环境要求：Node 24.18.0（.nvmrc；下限 >= 22.22.1）、pnpm（packageManager 字段锁定 10.6.5）
pnpm install

# 前后端并行启动（web: :5173 / server: :3001）
pnpm dev

# 只起某一端
pnpm dev:web
pnpm dev:server
```

### 后端环境变量

复制 `apps/server/.env.example` 为 `apps/server/.env`（均可选，有默认值）：

| 变量          | 默认                | 说明                           |
| ------------- | ------------------- | ------------------------------ |
| `PORT`        | `3001`              | 服务端口                       |
| `CORS_ORIGIN` | 未设置（CORS 关闭） | 跨域来源，同源反代部署无需设置 |
| `LOG_LEVEL`   | `info`              | pino 日志级别                  |

## 常用命令

```bash
pnpm build        # 全仓构建（拓扑序：shared → web / server）
pnpm typecheck    # 全仓类型检查（递归三个包）
pnpm lint         # ESLint（覆盖整个 monorepo）
pnpm lint:style   # Stylelint（web 样式）
pnpm format       # Prettier 格式化
pnpm format:check # Prettier 校验

# 单包操作
pnpm --filter @personal-profile/server build
pnpm --filter @personal-profile/web dev
```

## API

| 端点               | 说明                                                       |
| ------------------ | ---------------------------------------------------------- |
| `GET /api/health`  | 健康检查：status / uptime / timestamp                      |
| `GET /api/profile` | 个人简介数据（Controller → UseCase → 领域实体的 DDD 链路） |

错误响应统一为 `{ statusCode, message, path, timestamp }`（全局异常过滤器）；日志为 pino 单行 JSON（`NODE_ENV=development` 时启用 pino-pretty 美化输出）。

## 部署

- **前端**：`apps/web/dist/` 为纯静态产物，任意静态托管（OSS/CDN/nginx）可跑；腾讯 EdgeOne Makers 由根目录 `edgeone.json` 驱动（Node 24.18.0、只安装 shared+web、输出 `apps/web/dist`），**控制台「项目设置 → Node.js 版本」也须选 24.18.0**（平台只会切换预装版本，填非预装版本会直接 Build error，见 MEM-004）
- **后端**：仓库根提供 `apps/server/Dockerfile`（node:22-slim 多阶段构建）；也可用 `pnpm --filter @personal-profile/server deploy --prod --legacy <dir>` 导出仅生产依赖的独立目录后 `node dist/main.js` 运行
- **EdgeOne + 自建后端（当前线上形态）**：前端托管在 EdgeOne Makers（自定义域名 `www.skystarchen.cn`，已备案）；EdgeOne 仅托管静态产物，`/api/*` 由仓库根 `cloud-functions/api/[[default]].js`（EdgeOne Cloud Function）服务端反代到自建后端，浏览器只访问同源 HTTPS，无跨域问题
  1. 后端部署在轻量应用服务器（IP `150.158.85.78`）：`docker build -f apps/server/Dockerfile -t personal-profile-server .` → `docker run -d --restart=always -p 127.0.0.1:3001:3001 personal-profile-server`（仅监听本机回环，由 nginx 对外）
  2. 服务器 nginx 监听 80/443，`api.skystarchen.cn`（DNS A 记录指向 `150.158.85.78`）反代到 `http://127.0.0.1:3001`，用 certbot 申请免费 HTTPS 证书
  3. EdgeOne Makers 控制台 → 项目设置 → 环境变量新增 `API_ORIGIN=https://api.skystarchen.cn`（不带末尾斜杠），保存后重新部署
  4. 验证：`curl https://api.skystarchen.cn/api/health` 与 `curl https://www.skystarchen.cn/api/health` 均返回 200
  - 备选：不配子域名时可直接 `API_ORIGIN=http://150.158.85.78:3001`（放行 3001 端口，明文 HTTP）
- **同机 nginx 备选形态**：nginx 同源反代 —— `/` 走静态产物，`/api/*` 转发到 127.0.0.1:3001，同源下无需 CORS

### 自动部署

**后端**（`.github/workflows/deploy.yml` + `scripts/deploy-server.sh`）：

- 触发：`CI` 工作流在 `main` 分支由 push 触发且成功完成后自动执行（PR 触发的 CI 不部署）
- 路径门控：`git diff HEAD~1 HEAD` 命中 `apps/server/**`、`packages/shared/**`、`pnpm-lock.yaml`、`package.json`、`pnpm-workspace.yaml`、`.nvmrc`、`.npmrc` 才部署；仅前端或文档改动跳过部署
- 执行：通过系统 `ssh` 登录服务器，以 `bash -s` 执行当前提交里的 `scripts/deploy-server.sh`（固定 origin 为 gh-proxy 地址 → `git pull --ff-only` → `docker build` → 重建容器 → 轮询 `/api/health` 最多 30 秒 → 失败打印容器日志并退出 → `docker image prune -f`）
- Secrets（GitHub 仓库 Settings → Secrets and variables → Actions）：`SSH_HOST`（`150.158.85.78`）、`SSH_USER`（`root`）、`SSH_PRIVATE_KEY`（部署专用 ed25519 私钥）
- 手动重跑：Actions 页面选择 `Deploy Server` → 对应运行记录 → Re-run jobs；也可在服务器上直接 `bash /opt/personal-profile/scripts/deploy-server.sh`
- 服务器前提：`/opt/personal-profile` 为 git 仓库且能通过 gh-proxy 拉取代码；Docker 已安装并运行

### 前端部署门控（main 分支保护）

EdgeOne Makers 生产环境固定关联 `main` 且「推送即部署」（官方 API 文档明确 `AutoDeploy` 对 Production 不生效、生产分支不可修改），无法在 EdgeOne 侧关闭自动部署。通过 GitHub `main` 分支保护让「CI 全绿」成为提交进入 `main` 的前置条件，从而保证 EdgeOne 只在 CI 通过后才部署前端：

- 配置：仓库管理员在本机执行一次 `gh auth login && bash scripts/setup-branch-protection.sh`（幂等，可重复执行）；或在 GitHub 仓库 Settings → Branches → Add branch protection rule 为 `main` 手动勾选等价项
- 规则：禁止直接 push、必须经 Pull Request 合并、审批人数为 0（个人项目无法审批自己的 PR）、必需状态检查 `Lint & Format (repo-wide)` / `Web (typecheck / stylelint / build)` / `Server (typecheck / build / smoke)`、要求分支为最新、禁止强推与删除、管理员同样受限
- 启用后的日常流程：新建 feature 分支 → push → 在 GitHub 开 PR → 等 CI 全绿 → 合并到 `main`；合并后 EdgeOne 部署前端，`Deploy Server` 按后端路径门控决定是否部署后端
- 注意：必需状态检查名称与 `.github/workflows/ci.yml` 三个 job 的 `name` 强耦合，改 job 名时须同步改 `scripts/setup-branch-protection.sh` 并重新执行；`Web`/`Server` 按路径门控，未命中时显示 skipped，GitHub 视同通过

## 需求开发流程（OpenSpec）

新功能、迁移、架构调整类需求必须走 spec 驱动流程（详见 `docs/rules/RULE-007-openspec-workflow.md`）：

```
openspec new change <name>   # 命名：页面级 page-* / 公用级 common-{category}-*
→ proposal → specs → design → tasks
→ 停顿：等用户确认后才实施（apply 闸门）
→ 实施 + 验证（typecheck / lint / build 全绿）
→ 停顿：等用户确认后才归档（archive 闸门）
→ openspec archive → 删除 openspec/changes 目录
```

OpenSpec CLI 已在 devDependencies 中（`pnpm exec openspec`），skills 随仓库走（`.agents/skills/`），clone 后无需额外安装。

## 规范文档

面向 AI 编码助手与协作者的项目规范入口：[`AGENTS.md`](AGENTS.md) → [`docs/index.md`](docs/index.md)（rules 与 memories 索引）。

## License

MIT
