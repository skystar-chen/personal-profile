# MEM-007: framer-motion height:auto 动画回滚滚动导致菜单点击「失效」

> 踩坑次数: 1 | 状态: 待观察
>
> **TL;DR**: framer-motion 对 `height: 0 ↔ auto` 做测量时会记录 `suspendedScrollY = window.pageYOffset`，并在测量结束后执行 `window.scrollTo(0, suspendedScrollY)`。若在同一交互里刚触发 `scrollIntoView({ behavior: 'smooth' })`，这个回滚会把滚动顶回原位，表现为「点了菜单项没反应」。折叠高度动画改用 CSS `grid-template-rows: 0fr → 1fr`，不触碰 `window.scrollTo`。

## 踩坑记录

### 第 1 次 — 2026-12-21

- **现象**: 移动端展开导航菜单后点击任一项（如「项目」），菜单正常收起但页面不滚动；桌面端同一 `scrollTo` 函数正常
- **根因**: 移动端菜单面板用 `<motion.nav initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }}>`。`setMenuOpen(false)` 触发退出动画时，framer-motion 的 `height` keyframe resolver 在 `measureInitialState()` 记录 `suspendedScrollY`（此时在顶部为 0），测量完成后 `window.scrollTo(0, 0)` 把刚发起的平滑滚动顶回顶部（调用栈：`framer-motion.js measureAllKeyframes → window.scrollTo(0, suspendedScrollY)`）
- **排查**: 在页面注入 `scrollTo`/`scrollIntoView` 钩子并打印调用栈，确认 `scrollIntoView` 被调用后 20ms 内被 framer 的 `window.scrollTo(0, 0)` 覆盖
- **处理**:
  1. 菜单面板高度过渡改为纯 CSS `grid-template-rows: 0fr → 1fr` + `opacity/transform`，不再使用 framer 的 `height: auto` 动画
  2. 锚点定位改用 `offsetTop` 链累加 + 固定顶栏高度（56/64px），不读 `header.getBoundingClientRect().height`（菜单展开过渡期会读到含面板的偏大高度），也不依赖 `scrollIntoView`（区块进场动画的 transform 会让落点偏移）
- **备注**: `ProjectsSection.tsx` 的卡片展开同样用了 `height: 0 ↔ auto`，但该交互不伴随页面滚动，暂无冲突；后续如在其展开时联动滚动需留意同类问题

## 教训

1. 同一次交互里「触发页面滚动 + 播放 framer-motion 高度动画」时，优先用 CSS grid 折叠动画，或把滚动放到动画结束之后
2. 调试「点击无反应」先用 CDP 注入调用钩子抓调用栈，比读代码猜更快
