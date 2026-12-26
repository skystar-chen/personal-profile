# MEM-010: ReactMarkdown 每次渲染新建内联 components 导致媒体重挂

> 踩坑次数: 1 | 状态: 待观察
>
> **TL;DR**: 在 `ReactMarkdown` 的 `components` 中直接写内联箭头组件，每次父组件重渲染都会产生新的组件类型；React 会卸载并重新挂载对应节点。消息中的音频/视频因此暂停、重新加载，布局高度变化引起滚动抖动。用 `useMemo` 稳定 `components` 引用，并给消息渲染组件加 `memo`、回调加 `useCallback`。

## 踩坑记录

### 第 1 次 — 2026-12-26 21:00 左右（回复内联媒体滚动重载修复）

- **现象**: AI 回复中的音频/视频在滚动窗口、触发「回到底部」按钮显隐等重渲染时，播放中的音频暂停、视频重新加载，滚动位置出现抖动。
- **根因**: `RichContent.tsx` 的 `MarkdownText` 每次渲染都向 `ReactMarkdown` 传入新的内联 `components.a` / `components.img` / `components.table` 函数；滚动时对话页 `pinned` 状态切换引起整棵树重渲染，组件类型变化导致 `MarkdownMediaLink` 下方的 `AudioPlayer` 与 `<video>` 被卸载重挂。另外自动吸底副作用依赖 `pinned`，滚动跨过阈值会立即把滚动位置吸附到底部。
- **处理**:
  1. `MarkdownText` 使用 `useMemo<Components>` 缓存 `components`，依赖稳定的 `onPreview`（`RichContent` 内用 `useCallback`）。
  2. `RichContent` 用 `memo` 包裹，`remarkPlugins` 提为模块常量，历史消息在滚动重渲染时直接跳过。
  3. 自动吸底副作用改为读取 `pinnedRef`，只依赖 `displayed` 与 `messages.length`，滚动回到底部阈值时不强制吸附。
- **备注**: 任何把组件映射传给 `ReactMarkdown` 的场景都要保证映射里的函数引用跨渲染稳定。

## 教训

1. 传给第三方渲染器的 `components` 映射与其中的内联组件必须保持引用稳定，否则等价于每次渲染新建组件类型。
2. 消息流中嵌有可播放媒体时，避免滚动状态变化引起整条消息重渲染；用 `memo` 隔离历史消息。
3. 自动滚动跟随不要在「用户滚回底部」时立刻改写 `scrollTop`，应在内容增长时跟随。
