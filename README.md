# Personal Profile

个人简介与 AI 分身网站 —— pnpm workspace monorepo：前端 React 19 + Vite，后端 NestJS 12（DDD 分层）+ SQLite（sqlite-vec + FTS5），共享类型贯通前后端；根路径 `/` 为 AI 对话页，`/profile` 为个人简介页。

## 项目结构

```
personal-profile/
├── apps/
│   ├── web/                  # 前端（@personal-profile/web）
│   │   └── src/
│   │       ├── main.tsx      # 入口
│   │       ├── App.tsx       # 路由（BrowserRouter）
│   │       ├── api/          # request.ts（个人简介）+ ai-client.ts / chat-stream.ts（AI 接口与 SSE）
│   │       ├── store/        # Zustand stores（auth-store / chat-store）
│   │       └── pages/
│   │           ├── index/    # AI 对话页（/）：游客与本人模式、流式码字、富消息、附件上传
│   │           └── profile/  # 个人简介页（/profile）：原九区块 + 悬浮 AI 入口
│   └── server/               # 后端（@personal-profile/server），NestJS + DDD 四层
│       └── src/
│           ├── config/       # ai-config.ts：环境变量与路径解析
│           ├── database/     # seed.ts（profile.db）与 ai/（ai.db、sqlite-vec、FTS5、账号种子）
│           ├── modules/
│           │   ├── ai-core/        # 全局 AI 基础设施（数据库、DeepSeek、Ollama、抓取、解析、分词）
│           │   ├── auth/           # 本人账号、scrypt 密码、会话 Cookie、守卫、登录限流
│           │   ├── chat/           # 游客门禁、本人对话先落库、SSE、媒体上传与 Range 读取
│           │   ├── knowledge/      # RAG + RRF、轻量 GraphRAG、LLM Wiki、入库队列、定时编译
│           │   ├── profile/        # GET /api/profile（保持不变）
│           │   └── health/         # GET /api/health
│           └── main.ts
├── packages/
│   └── shared/               # 前后端共享类型（@personal-profile/shared，纯类型 / 常量）
├── openspec/                 # OpenSpec 需求驱动开发（specs/ 为系统行为唯一事实来源）
├── docs/                     # 项目规范（AGENTS.md → docs/index.md 为入口）
├── scripts/                  # deploy-server.sh、check-node.mjs、setup-branch-protection.sh
└── .github/workflows/        # ci.yml / deploy.yml
```

## 技术栈

| 层     | 技术                                                                                                                                                                                 |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 前端   | React 19 / TypeScript 6 / Vite 8 / Ant Design 6 / UnoCSS / React Router 7 / Zustand / ahooks / framer-motion / react-markdown + remark-gfm / idb / dayjs                             |
| 后端   | NestJS 12 / @nestjs/config / class-validator + ValidationPipe / nestjs-pino / better-sqlite3 / sqlite-vec / @node-rs/jieba / @nestjs/schedule / cheerio / mammoth / pdf-parse / xlsx |
| AI     | 本地 Ollama `bge-m3`（1024 维 Embedding） / DeepSeek API（游客分类、流式问答、图谱抽取、Wiki 编译）                                                                                  |
| 共享   | packages/shared（纯类型与常量：审计字段、聊天分段、SSE 事件、认证、媒体、可见性）                                                                                                    |
| 工具链 | Node 24.18.0（`.nvmrc` 锁定；下限 ≥ 22.22.1）/ pnpm 10 / ESLint flat config / Stylelint / Prettier / Husky + lint-staged / Commitlint (Angular) / Vitest                             |

## 快速开始

```bash
# 环境要求：Node 24.18.0（.nvmrc；下限 >= 22.22.1）、pnpm（packageManager 字段锁定 10.6.5）
pnpm install

# 配置后端环境变量（见下表；至少设置 DEEPSEEK_API_KEY、OWNER_USERNAME、OWNER_PASSWORD）
cp apps/server/.env.example apps/server/.env

# 前后端并行启动（web: :5173 / server: :3001）
pnpm dev

# 只起某一端
pnpm dev:web
pnpm dev:server
```

### 后端环境变量（`apps/server/.env`，禁止提交真实值）

| 变量                           | 默认                       | 说明                                                                            |
| ------------------------------ | -------------------------- | ------------------------------------------------------------------------------- |
| `PORT`                         | `3001`                     | 服务端口                                                                        |
| `CORS_ORIGIN`                  | 未设置（CORS 关闭）        | 跨域来源；生产设为 `https://www.skystarchen.cn` 并自动开启凭证支持              |
| `LOG_LEVEL`                    | `info`                     | pino 日志级别；已对 authorization / cookie / set-cookie 脱敏                    |
| `NODE_ENV`                     | `development`              | `production` 时 Cookie 带 `Secure`，并关闭 pino-pretty                          |
| `DEEPSEEK_API_KEY`             | 空                         | 必填；缺失时 AI 接口返回 503「AI 服务未配置」，健康检查与简介不受影响           |
| `DEEPSEEK_BASE_URL`            | `https://api.deepseek.com` | DeepSeek API 地址                                                               |
| `DEEPSEEK_CHAT_MODEL`          | `deepseek-flash`           | 问答、分类、图谱抽取与 Wiki 编译优先使用的模型                                  |
| `DEEPSEEK_FALLBACK_CHAT_MODEL` | `deepseek-chat`            | 主模型不可用（模型不存在/不支持）时自动回退的备用模型                           |
| `WEB_SEARCH_PROVIDER`          | `auto`                     | 本人模式联网搜索提供方：`auto` / `bing` / `tavily` / `off`；非法值按 `off` 处理 |
| `TAVILY_API_KEY`               | 空                         | 可选；Tavily Search API Key，配置后 `auto` 自动选用 Tavily                      |
| `OWNER_USERNAME`               | 空                         | 本人账号（`sky-star`），仅首次启动写入数据库                                    |
| `OWNER_PASSWORD`               | 空                         | 本人初始密码，仅首次启动用于生成 scrypt 哈希，不落明文                          |
| `OWNER_DISPLAY_NAME`           | `陈星星`                   | 本人展示名                                                                      |
| `OLLAMA_BASE_URL`              | `http://127.0.0.1:11434`   | 本地 Ollama 地址；部署时为 `http://personal-profile-ollama:11434`               |
| `EMBEDDING_MODEL`              | `bge-m3`                   | Embedding 模型，维度固定 1024                                                   |
| `AI_DB_PATH`                   | `data/ai.db`               | AI 数据库路径（相对 server 包根解析）                                           |
| `MEDIA_ROOT`                   | `data/media`               | 媒体存储目录（相对 server 包根解析）                                            |
| `WIKI_COMPILE_CRON`            | `0 3 * * 1`                | Wiki 增量编译计划：每周一 03:00（按 `TZ` 时区）                                 |
| `WIKI_COMPILE_ENABLED`         | `true`                     | `false` 时不注册定时任务，手动触发接口仍可用                                    |
| `TZ`                           | `Asia/Shanghai`            | 时区                                                                            |

前端可选环境变量：`VITE_AI_API_BASE_URL`（未设置时开发环境为 `/api`，生产环境为 `https://api.skystarchen.cn/api`）。

### 本人模式联网搜索

- **仅本人可用**：仅本人登录后的对话向模型暴露 `web_search`（联网搜索）与 `fetch_url`（读取公网网页正文），由模型通过 `tool_choice=auto` 按需决定是否调用；游客对话不携带任何工具也不发起外部请求。
- **提供方选择**：`WEB_SEARCH_PROVIDER=auto`（默认）在 `TAVILY_API_KEY` 非空时使用 Tavily Search API，否则使用无需密钥的 Bing HTML 检索；也可显式设为 `bing` 或 `tavily`（显式 `tavily` 缺密钥会关闭联网并告警）；非法取值按 `off` 处理并告警。
- **关闭方式**：设置 `WEB_SEARCH_PROVIDER=off` 并重启服务，即可回到纯本地知识问答，不携带任何联网工具。
- **出网域名**：服务器需能访问 `https://www.bing.com`（Bing 模式）或 `https://api.tavily.com`（Tavily 模式）；出网受限时使用 `off`。
- **第三方数据说明**：模型生成的搜索查询词会发送给所选第三方搜索提供方（Bing 或 Tavily），仅发生在本人模式且模型决定调用工具时；工具调用与结果不写入会话消息、长期记忆与知识库，仅最终助手答复按既有逻辑落库。
- **安全与限额**：单条消息最多 3 轮工具循环、每轮最多 4 次执行、同轮重复调用复用结果；`web_search` 每轮最多 5 条结果（标题 ≤200 字符、摘要 ≤500 字符）；`fetch_url` 仅允许 http/https 公网地址（长度 ≤2048），复用安全抓取器的 DNS 私网拦截、最多 3 次重定向、2MB 响应上限与 10 秒超时，正文截断至 6000 字符；模型不支持工具调用时自动降级为普通流式回答。

## 常用命令

```bash
pnpm build        # 全仓构建（拓扑序：shared → web / server）
pnpm typecheck    # 全仓类型检查（递归三个包）
pnpm test         # server Vitest 单元测试
pnpm lint         # ESLint（覆盖整个 monorepo）
pnpm lint:style   # Stylelint（web 样式）
pnpm format       # Prettier 格式化
pnpm format:check # Prettier 校验

# 单包操作
pnpm --filter @personal-profile/server test
pnpm --filter @personal-profile/server build
pnpm --filter @personal-profile/web dev
```

## 路由与功能

- `/`：AI 对话页。未登录默认游客模式，只允许纯文本、历史存浏览器 IndexedDB、不写服务端数据库；服务端 DeepSeek 分类器拦截与陈星星无关的问题并返回「只能沟通与我有关的内容哟~」；网站上已公开写明的内容（如简历中的手机号、邮箱，以及后续公开的长期记忆与 Wiki 内容）可以回答，索取未公开的个人隐私与账号安全信息时返回「涉及个人隐私与账号安全的信息，且小主未公开，我不能回答哟~」。点击「本人登录」使用账号 `sky-star` 与 `.env` 中配置的初始密码登录；登录后可上传附件（单文件 ≤100MB，单次批量与单条消息最多 5 个，默认公开，上传说明明确不公开或内容命中敏感信息时自动仅本人可见）、按需联网搜索与读取公网网页、在对话中把指定长期记忆与关联媒体设置为公开、会话与消息先落库、输入内容进入长期记忆。右上「个人简介」跳转 `/profile`。
- `/profile`：个人简介页（原九区块与 Footer 备案信息不变），右下角悬浮「和 AI 聊聊」返回 `/`。
- 个人简介接口 `GET /api/profile` 与 `GET /api/health` 保持原有契约。

## API

| 端点                                   | 方法 | 鉴权         | 说明                                                                                                                                                                      |
| -------------------------------------- | ---- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/health`                          | GET  | 无           | 健康检查：status / uptime / timestamp                                                                                                                                     |
| `/api/profile`                         | GET  | 无           | 个人简介数据（DDD 链路保持不变）                                                                                                                                          |
| `/api/auth/login`                      | POST | 来源头       | `{ username, password }`；成功签发 HttpOnly `pp_session` Cookie（7 天）                                                                                                   |
| `/api/auth/logout`                     | POST | 来源头       | 撤销当前会话并清除 Cookie                                                                                                                                                 |
| `/api/auth/me`                         | GET  | 无           | `{ authenticated, account }`                                                                                                                                              |
| `/api/chat/guest/stream`               | POST | 无           | 游客 SSE：`{ message, history }`，不落库；越界固定拒绝                                                                                                                    |
| `/api/chat/owner/stream`               | POST | 本人         | 本人 SSE：`{ conversationId?, clientMessageId, text?, attachmentIds? }`                                                                                                   |
| `/api/chat/conversations`              | GET  | 本人         | 会话列表，`lastMessageAt` 倒序，`limit`（默认 20，最大 50）与 `cursor`                                                                                                    |
| `/api/chat/conversations/:id/messages` | GET  | 本人         | 会话全部消息，`createdAt` 升序，含 `contentParts` 与附件视图                                                                                                              |
| `/api/media/upload`                    | POST | 本人         | `multipart/form-data` 字段 `file`，单文件 ≤100MB；返回 `{ asset }`                                                                                                        |
| `/api/media/:id/meta`                  | GET  | 公开媒体游客 | 媒体元数据（`MediaAssetView`，含 `path='/api/media/<id>'`），不返回文件内容；访问判定与 `/api/media/:id` 一致：公开媒体 200，`owner` 媒体匿名 401、非所属 404、不存在 404 |
| `/api/media/:id`                       | GET  | 公开媒体游客 | 媒体流式读取，支持 `Range`（206）；`visibility='public'` 免登录，`owner` 媒体需所属本人；音视频图片 inline，附件 attachment                                               |
| `/api/knowledge/wiki/compile`          | POST | 本人         | 手动触发 Wiki 增量编译；返回运行记录，运行中返回 409                                                                                                                      |

- 写接口需携带请求头 `X-Requested-With: XMLHttpRequest`（缺少返回 403）。
- 统一错误响应：`{ statusCode, message, path, timestamp }`。
- SSE 事件：`meta`（`conversationId`、`userMessageId`、`assistantMessageId`、`title`、`createdAt`、`refused`）、`delta`（`{ text }`）、`tool`（仅本人模式工具，含联网工具与 `publish_memory`：`{ name, status: 'start' | 'done' | 'error', detail }`）、`done`（`{ messageId, finishedAt }`）、`error`（`{ code, message }`）；每 15 秒发送 `: ping` 心跳。
- 登录限流：同 IP + 用户名 15 分钟失败 5 次锁定 15 分钟；游客对话每 IP 10 分钟 20 次；本人对话每账号 10 分钟 120 次（429）。
- 全部业务表含 `id`（UUIDv7）、`created_by_id`、`created_by_name`、`created_at`、`updated_by_id`、`updated_by_name`、`updated_at`；时间统一为毫秒时间戳数字。

## 知识库与长期记忆

- 数据库：`apps/server/data/ai.db`（WAL、外键、sqlite-vec 扩展），媒体：`apps/server/data/media/{yyyy}/{mm}/<uuid>.<ext>`；现有 `apps/server/data/profile.db` 与 `profile` 模块不改动。
- **RAG**：切片 400 至 700 字符、重叠约 80 字符；`bge-m3` 1024 维向量写入 `vec_chunks`（按 `visibility` 分区）；中文分词写入 FTS5；向量 Top30 + BM25 Top30 经 RRF（k=60）融合取 Top8 注入 DeepSeek 上下文；Ollama 不可用时退化为 FTS5 单路。
- **GraphRAG**：DeepSeek 抽取实体关系写入 `graph_node` / `graph_edge`（带来源 `chunk_id`），提示词限制实体最多 10 个、关系最多 10 条、每个实体别名最多 2 个、实体摘要与关系描述各不超过 40 字；抽取调用起始 `max_tokens=4000`、超时 90 秒；JSON 类调用检查 `finish_reason`，输出被截断或返回非法 JSON 时按 `max_tokens` 翻倍有限重试（最高 8000，最多 3 次尝试）并在耗尽后抛出明确错误；单个切片抽取失败记录告警并继续处理其余切片，全部切片失败才触发任务退避重试，至少一个切片成功时将来源标记为 `ready`；检索时做实体链接并展开 1 至 2 跳子图；Wiki 主题页承担全局摘要。
- **LLM Wiki**：每周一 03:00 按时间范围补偿编译，`wiki_compile_run` 记录每次的 `range_start_at` 与 `range_end_at`：起点取最近成功或跳过运行的终点（旧记录回退 `watermark_after`），终点为本次启动时的服务端快照；候选来源为 `visibility='public'` 且 `wiki_dirty=1` 或 `updated_at` 落在 `(起点, 终点]` 的来源，按 `updated_at`、`id` 升序排序；无候选时写 `skipped` 并推进范围且不调用 DeepSeek；有候选时每批最多 30 条分片规划与写作，同一 `slug` 跨分片草稿合并（最新正文、引用并集、重建切片），全部成功后单事务发布页面并清除脏标记；成功或跳过推进范围，失败（LLM 未配置、鉴权失败、欠费、不可用、超时、非法 JSON 或数据库错误）保留上一版、脏标记不清除、范围不推进，下次编译自动跨范围补偿。
- **录入**：本人消息对应的文本、网文链接（服务端抓取正文，拒绝内网地址与回环地址）、文件（txt、md、csv、html、pdf、docx、xlsx、xls 抽取正文）与媒体元数据（图片、音频、视频首版只索引文件名、输入说明、MIME、大小、宽高、时长；切片正文只写入 `[媒体元数据]` 行，不再固化 `/api/media/<mediaId>` 访问地址，不做 OCR、转写与关键帧识别）通过 `ingest_job` 异步处理，失败按 `min(2^attempts, 60)` 秒退避、最多 5 次。
- **可见性**：本人录入的文本、抽取元数据与媒体原文件默认 `public`，游客检索在数据访问层强制 `public`；`GET /api/media/:id` 对 `visibility='public'` 的媒体允许游客读取，`owner` 媒体仅所属本人可读；原始会话与 Wiki 历史版本仅本人可读。敏感信息判定与游客门禁共用 `apps/server/src/common/personal-sensitive.ts` 的 `SENSITIVE_INFO_RULES` 规则表（微信、QQ、手机号、邮箱、联系方式、密码/验证码/恢复码等凭据、身份证/护照等证件、学籍学历、银行卡/支付账户、公积金/纳税/收入流水、体检病历、房产婚姻证件共 12 类）：上传侧按内容是否包含敏感值或敏感材料关键词判定，游客侧按问句类别且公开资料是否已写明对应实际敏感值判定（仅出现关键词不算公开），分类器提示词同步同一类别列表。上传说明明确要求不公开（如「不公开」「仅自己可见」「保密」等），或说明、文件名、文件抽取正文命中个人敏感信息（手机号、邮箱、证件号、银行卡、微信/QQ、账号密码、验证码，以及身份证、纳税申报表、学籍验证报告、体检报告、助记词等敏感材料）时自动标记为 `owner`，文件在入库抽取正文后命中会级联降级来源、关联媒体与切片并删除公开向量；未被消息引用的孤儿上传保持 `owner`。本人在对话中要求公开某条长期记忆时，模型调用 `publish_memory` 按关键词匹配对应来源，并在单个事务内把来源、切片、向量（删除后由 `embed` 任务按公开分区重建）、图谱节点与边以及关联媒体文件同步更新为 `public`；对话证据组装时按当前请求模式与媒体 `visibility` 动态生成唯一一行 `媒体访问地址：/api/media/<mediaId>`：游客仅公开媒体、本人可引用公开与 `owner` 媒体、关联媒体缺失不注入，并先剥离历史切片中固化的 `访问地址：` 片段（历史切片不重建）；系统提示词要求 AI 用 `[名称](/api/media/<mediaId>)` 或 `![名称](/api/media/<mediaId>)` 原样引用证据地址，未给出地址时如实说明无法直接播放、查看，不得编造。前端识别回复及本地历史 Markdown 中的 `/api/media/<mediaId>` 链接，调用 `GET /api/media/:id/meta` 按类型在消息流内渲染与上传消息一致的音频播放条、视频播放器、图片预览或文件下载卡片，元数据按登录态隔离缓存、加载失败降级为不可点击文字，消息流中不出现指向 `/api/media/` 的锚点。启动时通过 `PRAGMA user_version` 一次性对齐历史已关联媒体的可见性。

## 部署

- **前端**：`apps/web/dist/` 为纯静态产物，任意静态托管（OSS/CDN/nginx）可跑；腾讯 EdgeOne Makers 由根目录 `edgeone.json` 驱动（Node 24.18.0、只安装 shared+web、输出 `apps/web/dist`），**控制台「项目设置 → Node.js 版本」也须选 24.18.0**（平台只会切换预装版本，填非预装版本会直接 Build error，见 MEM-004）。
- **后端**：`apps/server/Dockerfile` 为 `node:24-slim` 多阶段构建（仅生产依赖与编译产物，不含 `.env` 与 `data/`）；也可用 `pnpm --filter @personal-profile/server deploy --prod --legacy <dir>` 导出独立目录后 `node dist/main.js` 运行。
- **EdgeOne + 自建后端（当前线上形态）**：前端托管在 EdgeOne Makers（自定义域名 `www.skystarchen.cn`，已备案）；`/api/profile` 与 `/api/health` 经 `cloud-functions/api/[[default]].js` 同源反代到 `https://api.skystarchen.cn`（只读 GET 代理保持不变）。**AI、认证与媒体接口由前端直连 `https://api.skystarchen.cn/api`**，因此后端必须配置 `CORS_ORIGIN=https://www.skystarchen.cn` 以允许携带 Cookie 的跨域请求。
- **服务器（4 核 4GB、40GB SSD、3Mbps，轻量应用服务器 `150.158.85.78`）**：
  1. 准备 `apps/server/.env`（权限 600）：逐项写入上表变量，生产必填 `DEEPSEEK_API_KEY`、`OWNER_USERNAME=sky-star`、`OWNER_PASSWORD=<初始密码>`、`CORS_ORIGIN=https://www.skystarchen.cn`、`OLLAMA_BASE_URL=http://personal-profile-ollama:11434`、`TZ=Asia/Shanghai`。
  2. 部署脚本自动创建 `/opt/personal-profile/data` 与 `data/media`、Docker 网络 `personal-profile-net`、Ollama 容器 `personal-profile-ollama`（镜像 `ollama/ollama`，数据卷 `personal-profile-ollama-data:/root/.ollama`，仅内网访问，不发布 11434 端口，限制 `OLLAMA_MAX_LOADED_MODELS=1` 与 `OLLAMA_NUM_PARALLEL=1`）。
  3. 首次部署前或部署后拉取模型（3Mbps 下耗时较长，建议提前执行）：`docker exec personal-profile-ollama ollama pull bge-m3`。
  4. 后端容器启动参数：`--network personal-profile-net -p 127.0.0.1:3001:3001 -v /opt/personal-profile/data:/app/data --env-file /opt/personal-profile/apps/server/.env personal-profile-server`。
  5. 数据备份：定期备份宿主机 `/opt/personal-profile/data`（包含 `profile.db`、`ai.db` 与 `media/`），例如 `tar -czf /opt/backups/personal-profile-data-$(date +%F).tar.gz -C /opt/personal-profile data`。
- **Nginx（`api.skystarchen.cn`）**：在现有 443 server 块中增加或确认以下配置，修改后执行 `nginx -t && nginx -s reload`：

```nginx
server {
  server_name api.skystarchen.cn;
  client_max_body_size 110m;
  client_body_timeout 600s;

  location /api/chat/guest/stream {
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 300s;
    proxy_send_timeout 300s;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }

  location /api/chat/owner/stream {
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 300s;
    proxy_send_timeout 300s;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }

  location /api/media/upload {
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_request_buffering off;
    proxy_read_timeout 600s;
    proxy_send_timeout 600s;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }

  location /api/ {
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_read_timeout 60s;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

Nginx 默认透传 `Cookie`、`Set-Cookie`、`Origin`、`X-Requested-With`、`Range` 与 `Content-Range`；`/api/media/upload` 关闭请求缓冲以支持 100MB 文件流式上传（3Mbps 下约 4 分 40 秒）。

### 自动部署

**后端**（`.github/workflows/deploy.yml` + `scripts/deploy-server.sh`）：

- 触发：`CI` 工作流在 `main` 分支由 push 触发且成功完成后自动执行（PR 触发的 CI 不部署）
- 路径门控：`git diff HEAD~1 HEAD` 命中 `apps/server/**`、`packages/shared/**`、`scripts/deploy-server.sh`、`pnpm-lock.yaml`、`package.json`、`pnpm-workspace.yaml`、`.nvmrc`、`.npmrc` 才部署；仅前端或文档改动跳过部署
- 执行：通过系统 `ssh` 登录服务器，以 `bash -s` 执行当前提交里的 `scripts/deploy-server.sh`（固定 origin 为 gh-proxy 地址 → `git pull --ff-only` → 校验 `.env` → 准备数据目录与 Ollama 容器 → `docker build` → 重建容器并挂载数据卷与 env-file → 轮询 `/api/health` 最多 30 秒 → 失败打印容器日志并退出 → `docker image prune -f`）
- Secrets（GitHub 仓库 Settings → Secrets and variables → Actions）：`SSH_HOST`（`150.158.85.78`）、`SSH_USER`（`root`）、`SSH_PRIVATE_KEY`（部署专用 ed25519 私钥）
- 手动重跑：Actions 页面选择 `Deploy Server` → 对应运行记录 → Re-run jobs；也可在服务器上直接 `bash /opt/personal-profile/scripts/deploy-server.sh`
- 服务器前提：`/opt/personal-profile` 为 git 仓库且能通过 gh-proxy 拉取代码；Docker 已安装并运行；`/opt/personal-profile/apps/server/.env` 已配置

### 前端部署门控（main 分支保护）

EdgeOne Makers 生产环境固定关联 `main` 且「推送即部署」，通过 GitHub `main` 分支保护让「CI 全绿」成为提交进入 `main` 的前置条件：

- 配置：仓库管理员在本机执行一次 `gh auth login && bash scripts/setup-branch-protection.sh`（幂等，可重复执行）；或在 GitHub 仓库 Settings → Branches → Add branch protection rule 为 `main` 手动勾选等价项
- 规则：禁止直接 push、必须经 Pull Request 合并、审批人数为 0、必需状态检查 `Lint & Format (repo-wide)` / `Web (typecheck / stylelint / build)` / `Server (typecheck / build / smoke)`、要求分支为最新、禁止强推与删除、管理员同样受限
- 启用后的日常流程：新建 feature 分支 → push → 在 GitHub 开 PR → 等 CI 全绿 → 合并到 `main`；合并后 EdgeOne 部署前端，`Deploy Server` 按后端路径门控决定是否部署后端
- 注意：必需状态检查名称与 `.github/workflows/ci.yml` 三个 job 的 `name` 强耦合，改 job 名时须同步改 `scripts/setup-branch-protection.sh` 并重新执行；`Web`/`Server` 按路径门控，未命中时显示 skipped，GitHub 视同通过

### 首次部署验收

1. `curl https://api.skystarchen.cn/api/health` 返回 200；`curl https://www.skystarchen.cn/api/profile` 返回 200。
2. 访问 `https://www.skystarchen.cn/` 呈现 AI 对话页；游客提问「介绍一下你自己」可流式回答；提问「今天深圳天气怎么样」返回「只能沟通与我有关的内容哟~」。
3. 访问 `/profile` 呈现个人简介页，点击右下角悬浮「和 AI 聊聊」回到 `/`；桌面端与 375px 视口下 Footer 备案信息完整可点击。
4. 点击「本人登录」，错误密码提示「账号或密码错误」；正确账号登录后可上传附件、查看历史会话并退出登录。
5. 登录后上传小文件并发送消息，确认 `GET /api/chat/conversations` 有记录、媒体可播放/下载；执行 `docker exec personal-profile-server ls -la /app/data` 确认 `ai.db` 与 `media/` 已持久化。
6. 登录后调用 `POST /api/knowledge/wiki/compile`（携带 `X-Requested-With: XMLHttpRequest`）返回运行记录（含 `rangeStartAt` 与 `rangeEndAt`）；无候选来源时运行记录状态为 `skipped` 并推进范围。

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
