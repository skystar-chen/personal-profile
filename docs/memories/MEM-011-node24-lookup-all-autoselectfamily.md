# MEM-011: Node 24 autoSelectFamily 要求自定义 lookup 支持 all=true

> 踩坑次数: 1 | 状态: 待观察
>
> **TL;DR**: Node 24 默认开启 `autoSelectFamily`，`http`/`https` 请求会以 `options.all === true` 调用自定义 `lookup` 并期望回调收到地址数组；若只回调单个 `(err, address, family)`，请求直接失败并报 `ERR_INVALID_IP_ADDRESS: Invalid IP address: undefined`。`SafeLinkFetcher` 的 `fetch_url` 因此在 Node 24 下始终无法读取公网网页，单元测试未发起真实请求所以未发现，浏览器冒烟才暴露。

## 踩坑记录

### 第 1 次 — 2026-12-26 21:20 左右（联网搜索浏览器冒烟）

- **现象**: 冒烟中 `web_search` 正常返回结果，但 `fetch_url` 读取 `https://example.com` 始终返回 `fetch_failed`（网页读取失败），连 404 用例也在真正发请求前失败；直接调用编译产物 `SafeLinkFetcher.fetchPublicHtml` 抛出 `TypeError [ERR_INVALID_IP_ADDRESS]: Invalid IP address: undefined`。
- **根因**: `SafeLinkFetcher.requestOnce` 自定义的 `lookup` 无论 `options` 如何都只回调 `callback(null, preferred.address, preferred.family)`。Node 24 开启 `autoSelectFamily` 后会调用 `lookup(hostname, { all: true }, cb)`，期望第二参数为 `{ address, family }[]`；返回字符串被当成地址数组解析，地址为 `undefined`。既有单测只覆盖协议与回环字面量拒绝，未覆盖真实公网抓取路径。
- **处理**:
  1. 在 `safe-link-fetcher.ts` 导出 `selectPublicAddresses(addresses)`：空列表或含任一内网地址返回 `null`，否则返回 IPv4 优先排序的完整地址数组副本。
  2. `lookup` 中按 `options?.all` 分支：`all === true` 回调完整地址数组；否则回调首选单地址与 `family`。
  3. 新增 `selectPublicAddresses` 单测，覆盖 IPv4 优先、内网地址拦截与空列表；重新执行浏览器冒烟确认 `fetch_url` 能读取标题并返回 `Example Domain`。
- **备注**: 任何在 `http.request` / `https.request` / `net.connect` 中自定义 `lookup` 的实现，都必须处理 `options.all` 两种回调形态；Node 24 的 `autoSelectFamily` 默认开启。

## 教训

1. 自定义 DNS `lookup` 必须兼容 `options.all` 的数组回调形态，否则 Node 24 下会以 `ERR_INVALID_IP_ADDRESS` 失败。
2. 只覆盖参数拒绝与内网拦截的单元测试无法证明外部抓取链路可用，涉及真实网络调用的工具需要在可出网环境做一次端到端冒烟。
