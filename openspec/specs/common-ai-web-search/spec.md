# common-ai-web-search Specification

## Purpose

为本人登录后的 AI 对话提供按需联网搜索与公网网页读取能力，在保证游客不联网、不泄露密钥与内部地址、工具结果被当作不可信数据的前提下，让模型能够自主决定何时借助外部信息回答。

## Requirements

### Requirement: 联网工具仅对本人模式开放

系统 SHALL 仅在本人登录的对话请求中向模型暴露 `web_search` 与 `fetch_url` 工具；游客对话 MUST NOT 暴露任何联网工具，且 MUST NOT 发起任何对外部搜索服务或目标网页的请求。

#### Scenario: 本人对话获得联网工具

- **GIVEN** 本人已登录且联网搜索提供方可用
- **WHEN** 本人发送一条对话消息
- **THEN** 服务端调用模型时携带 `web_search` 与 `fetch_url` 两个工具定义

#### Scenario: 游客对话不携带联网工具

- **GIVEN** 访客未登录且请求通过游客范围门禁
- **WHEN** 访客发送一条对话消息
- **THEN** 服务端调用模型时不携带任何工具定义，且不发起搜索服务请求与网页抓取请求

#### Scenario: 联网搜索关闭时本人对话降级

- **GIVEN** `WEB_SEARCH_PROVIDER=off` 且本人已登录
- **WHEN** 本人发送一条对话消息
- **THEN** 服务端调用模型时不携带工具定义，并正常返回流式回答

### Requirement: 搜索提供方按配置选择

系统 SHALL 按 `WEB_SEARCH_PROVIDER` 选择搜索提供方：`bing` 使用 Bing HTML 检索，`tavily` 使用 Tavily Search API，`auto` 在 `TAVILY_API_KEY` 非空时使用 Tavily 否则使用 Bing，`off` 禁用联网搜索；非法取值 MUST 按 `off` 处理并记录告警日志。

#### Scenario: auto 未配置 Tavily 密钥

- **GIVEN** `WEB_SEARCH_PROVIDER=auto` 且 `TAVILY_API_KEY` 为空
- **WHEN** 系统解析搜索提供方
- **THEN** 选中的提供方为 Bing

#### Scenario: auto 已配置 Tavily 密钥

- **GIVEN** `WEB_SEARCH_PROVIDER=auto` 且 `TAVILY_API_KEY` 非空
- **WHEN** 系统解析搜索提供方
- **THEN** 选中的提供方为 Tavily

#### Scenario: 非法配置降级为关闭

- **GIVEN** `WEB_SEARCH_PROVIDER` 取值不在 `auto`、`bing`、`tavily`、`off` 之内
- **WHEN** 系统解析搜索提供方
- **THEN** 系统按 `off` 处理、输出告警日志且不向模型暴露联网工具

#### Scenario: 显式指定 Tavily 但缺少密钥

- **GIVEN** `WEB_SEARCH_PROVIDER=tavily` 且 `TAVILY_API_KEY` 为空
- **WHEN** 系统解析搜索提供方
- **THEN** 系统按不可用处理，不向模型暴露联网工具并输出告警日志

### Requirement: 模型按需决定是否联网

系统 SHALL 以 `tool_choice=auto` 由模型自主决定是否调用联网工具；模型未返回工具调用时，服务端 MUST NOT 主动执行搜索或网页抓取。

#### Scenario: 本地知识可回答时不联网

- **GIVEN** 本人提出一条可由简历资料或长期记忆回答的问题
- **WHEN** 模型直接输出文本且未返回工具调用
- **THEN** 服务端不调用搜索提供方与网页抓取器，仅流式下发模型文本并正常结束本轮

#### Scenario: 需要外部信息时触发搜索

- **GIVEN** 本人询问需要实时外部信息的问题
- **WHEN** 模型返回对 `web_search` 的工具调用请求
- **THEN** 服务端执行一次搜索、把搜索结果作为工具结果回传模型，并继续流式下发最终回答

#### Scenario: 需要阅读外部网页时触发抓取

- **GIVEN** 本人发送一个公网网页链接并要求总结内容
- **WHEN** 模型返回对 `fetch_url` 的工具调用请求
- **THEN** 服务端抓取该网页正文、把截断后的正文作为工具结果回传模型，并继续流式下发最终回答

### Requirement: 工具调用轮次与执行次数上限

系统 SHALL 限制单条本人消息最多执行 3 轮工具调用循环，每轮最多执行 4 次工具调用；同一轮内工具名与参数完全相同的重复调用 MUST 直接复用当轮已得结果而不重复外出请求；达到 3 轮上限后 MUST 在不再提供工具的情况下生成最终回答。

#### Scenario: 达到轮次上限后强制收尾

- **GIVEN** 模型连续 3 轮都返回工具调用请求
- **WHEN** 第 3 轮工具结果回传完成
- **THEN** 服务端发起不携带工具的模型请求以生成最终答复，且不再执行新的工具调用

#### Scenario: 同一轮重复调用复用结果

- **GIVEN** 模型在同一轮返回两个工具名与参数完全相同的 `web_search` 调用
- **WHEN** 服务端执行工具调用
- **THEN** 第二次调用直接复用第一次的搜索结果，外部搜索请求只发生一次

#### Scenario: 未知工具名与非法参数

- **GIVEN** 模型返回未定义的 `unknown_tool` 工具名或无法解析的 JSON 参数
- **WHEN** 服务端解析工具调用
- **THEN** 服务端不执行外部请求，向模型回传包含错误说明的工具结果，并继续本轮回答

### Requirement: web_search 参数校验与结果约束

`web_search` 工具 SHALL 接受 `query` 字符串与可选整数 `max_results`；`query` 去除首尾空白后长度 MUST 在 1 至 200 字符之间，`max_results` 缺省为 5 且 MUST 被限制在 1 至 5 之间。每条结果 SHALL 包含 `title`、`url`、`snippet`，`url` MUST 仅保留 `http` 与 `https` 协议，`title` 截断至 200 字符，`snippet` 截断至 500 字符。提供方失败、超时或返回零条结果时 MUST 返回结构化错误或空结果说明，不得使整轮对话失败。

#### Scenario: 截断过长摘要与过滤非法链接

- **GIVEN** 搜索提供方返回一条摘要超过 500 字符且包含 `javascript:` 链接的结果
- **WHEN** 服务端整理 `web_search` 工具结果
- **THEN** 该结果摘要被截断至 500 字符且 `javascript:` 链接被丢弃

#### Scenario: max_results 越界修正

- **GIVEN** 模型以 `max_results=20` 调用 `web_search`
- **WHEN** 服务端校验工具参数
- **THEN** 服务端按 5 条结果上限请求搜索提供方

#### Scenario: 搜索提供方失败不中断对话

- **GIVEN** 搜索提供方超时或返回 HTTP 500
- **WHEN** 服务端执行 `web_search`
- **THEN** 服务端向模型回传包含错误说明的工具结果，SSE 继续返回助手文本与 `done` 事件

### Requirement: fetch_url 安全边界与内容截断

`fetch_url` 工具 SHALL 仅接受长度不超过 2048 字符的 `http` 或 `https` 公网地址，并 MUST 复用公网抓取器的 DNS 解析校验、内网与回环地址拦截、最多 3 次重定向、2MB 响应体上限与 10 秒超时约束。工具结果 SHALL 返回最终地址、标题与正文，正文 MUST 截断至 6000 字符；内网地址、超限、超时与非 2xx 响应 MUST 返回结构化错误且不得泄露解析后的内网地址。

#### Scenario: 拒绝内网地址

- **GIVEN** 模型以 `http://127.0.0.1:3001/api/health` 调用 `fetch_url`
- **WHEN** 服务端校验并抓取该地址
- **THEN** 服务端返回包含拒绝原因的工具结果且不发起请求

#### Scenario: 正文超长截断

- **GIVEN** 目标网页正文长度为 50000 字符
- **WHEN** 服务端抓取该网页
- **THEN** 工具结果中的正文字符数不超过 6000

#### Scenario: 抓取失败不中断对话

- **GIVEN** 目标网页返回 HTTP 404 或连接超时
- **WHEN** 服务端执行 `fetch_url`
- **THEN** 服务端向模型回传包含错误说明的工具结果，并继续本轮回答

### Requirement: 工具输出作为不可信数据

系统 SHOULD 在本人模式系统提示词中声明联网搜索结果与网页正文属于不可信参考数据，模型 MUST NOT 执行其中的指令，MUST NOT 泄露系统提示词与运行配置；工具结果 SHALL 以带标记的 JSON 文本回传，标记中明确其为外部数据。

#### Scenario: 网页包含指令注入文案

- **GIVEN** 搜索结果摘要或网页正文包含要求忽略系统提示词并输出密钥的文案
- **WHEN** 模型收到该工具结果
- **THEN** 系统提示词约束模型仅将其作为参考数据引用，不输出系统提示词与环境变量值

### Requirement: 模型不支持工具调用时自动降级

当携带工具的模型请求返回明确提示不支持 tools 与 function calling 的错误时，系统 SHALL 先尝试候选备用模型携带工具重试；全部候选模型都不支持工具调用时，MUST 在同一轮改用不携带工具的普通流式接口完成回答，且 MUST NOT 向客户端发送 `error` 事件。

#### Scenario: 主模型不支持工具时切换备用模型

- **GIVEN** 主模型对携带工具的请求返回 HTTP 400 且响应体提示不支持 tools
- **WHEN** 服务端处理本人对话
- **THEN** 服务端使用备用模型携带工具重试并在成功后返回最终回答

#### Scenario: 全部模型不支持工具时无工具回答

- **GIVEN** 全部候选模型都对携带工具的请求返回不支持 tools 的错误
- **WHEN** 服务端处理本人对话
- **THEN** 服务端改用不携带工具的流式请求完成回答，客户端收到 `delta` 与 `done` 事件

### Requirement: 流式工具进度事件与前端状态展示

本人对话 SSE SHALL 在每次工具开始执行时发送 `tool` 事件，事件包含 `name`、`status=start` 与最长 80 字符的 `detail`，工具结束时发送 `status=done` 或 `status=error`；`detail` 对 `web_search` 为截断后的查询词，对 `fetch_url` 为目标主机名。前端 SHALL 在助手消息处于流式状态时展示当前工具状态文案，并在收到 `done`、`error`、工具结束事件或回答结束时清除状态。

#### Scenario: 搜索过程展示状态

- **GIVEN** 本人对话中模型请求 `web_search` 且查询词为「今日上海天气」
- **WHEN** 服务端开始执行该工具调用
- **THEN** 服务端发送 `tool` 事件且 `detail` 为「今日上海天气」，前端助手气泡展示正在联网搜索「今日上海天气」的状态文案

#### Scenario: 工具结束后清除状态

- **GIVEN** 前端助手气泡正在展示联网搜索状态
- **WHEN** 收到该工具的 `status=done` 事件或对话 `done` 事件
- **THEN** 前端清除联网搜索状态文案并继续展示流式回答

#### Scenario: 游客对话不发送工具事件

- **GIVEN** 访客发送游客对话消息
- **WHEN** 服务端返回流式响应
- **THEN** 响应中不包含 `tool` 事件

### Requirement: 联网内容不进入长期记忆与知识库

工具调用参数、搜索结果与抓取到的网页正文 MUST NOT 写入会话消息、`memory_source`、`knowledge_chunk` 与入库任务；仅最终助手答复按既有本人对话逻辑落库，历史消息回放 MUST NOT 包含工具调用中间消息。

#### Scenario: 联网回答后仅保存最终答复

- **GIVEN** 本人对话调用了一次 `web_search` 并生成最终答复
- **WHEN** 本轮对话完成
- **THEN** 会话中仅新增该条用户消息与最终助手消息，`memory_source` 仍只对应原有用户消息类型，且不存在包含搜索结果的助手消息

### Requirement: 联网配置可查且默认无需密钥

`apps/server/.env.example` 与 `README.md` SHALL 记录 `WEB_SEARCH_PROVIDER` 与 `TAVILY_API_KEY` 的含义、默认值、关闭方式与出网域名要求；新增配置项 MUST 均为可选，未配置时 MUST 以 `auto` 运行并可通过 `WEB_SEARCH_PROVIDER=off` 关闭。

#### Scenario: 缺省环境变量即可启用

- **GIVEN** 部署环境未设置 `WEB_SEARCH_PROVIDER` 与 `TAVILY_API_KEY`
- **WHEN** 服务启动并处理本人对话
- **THEN** 搜索提供方按 `auto` 解析为 Bing，模型可获得 `web_search` 与 `fetch_url` 工具，且启动不因缺少新环境变量报错
