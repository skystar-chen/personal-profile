# MEM-009: React Hooks lint 禁止 useEffect 内同步 setState

> 踩坑次数: 1 | 状态: 待观察
>
> **TL;DR**: 项目启用的 `eslint-plugin-react-hooks` 包含 `react-hooks/set-state-in-effect` 规则；在 `useEffect` 函数体里同步调用 `setState`（包括缓存命中时立即设置已就绪状态）会触发 lint 错误。应把可从外部缓存或 props 推导的状态放到渲染期计算，effect 只负责发起异步请求并在回调中 setState。

## 踩坑记录

### 第 1 次 — 2026-12-26 20:35 左右（AI 回复内联媒体渲染）

- **现象**: `apps/web/src/pages/index/_components/RichContent.tsx` 的 `useMediaMeta` 在 `useEffect` 内根据 `authStatus` 同步调用 `setState({ status: 'loading' })` 或缓存命中时 `setState({ status: 'ready', meta })`，`pnpm lint` 报 `react-hooks/set-state-in-effect`：Calling setState synchronously within an effect can trigger cascading renders。
- **根因**: ESLint 的 hooks 推荐规则会标记 effect 函数体中同步执行的 setState；异步回调内（Promise `.then`）的 setState 不受影响。缓存命中或依赖变化时的状态重置逻辑原本放在 effect 开头。
- **处理**:
  1. 渲染期直接读取模块级缓存 `mediaMetaCache.get(cacheKey)` 推导 `ready` 状态，effect 检测到已有缓存时直接 `return`。
  2. 未缓存时 effect 只发起异步加载，在 `.then` 回调内 `setResult({ key, meta })`；通过 `result.key === cacheKey` 判断结果是否属于当前登录态与媒体 ID，过期结果自动回退 `loading`。
  3. 重新执行 `pnpm lint` 与 `pnpm typecheck` 通过。
- **备注**: 同理，依赖变化需要重置加载态时可让派生 key 不匹配结果自动回到 loading，而不是在 effect 内同步 setState。

## 教训

1. 写数据加载 hook 时优先把「缓存命中 / loading / error」做成渲染期派生值，effect 只做副作用与异步回调 setState。
2. 遇到 `react-hooks/set-state-in-effect` 先检查是否可在渲染期推导，不要简单用 eslint-disable 绕过。
