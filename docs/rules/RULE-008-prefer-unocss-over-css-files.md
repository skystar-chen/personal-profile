# RULE-008: 前端样式优先使用 UnoCSS

> 来源: 主动申明（2026-12-26） | 优先级: 高
>
> **触发场景**: 在 `apps/web` 新增组件、修改样式、调整页面布局时必读。
>
> **TL;DR**: 前端样式优先写 UnoCSS 原子类 / 属性化写法 / `uno.config.ts` shortcuts；禁止为单个组件新增独立 `.css` 文件或往大 CSS 文件追加新组件样式。

## 详细规范

### 默认做法（优先）

- 布局、间距、排版、颜色、圆角、阴影、边框、响应式断点全部用 UnoCSS 原子类表达。
- 主题色使用 `uno.config.ts` 中已映射的 `sky-*`（`text-sky-600`、`bg-sky-50`、`border-sky-200`），其值为 `src/styles/theme.css` 的 CSS 变量；其他 CSS 变量用 arbitrary value（`text-[var(--xxx)]`）。
- 复用既有 shortcuts：`flex-center`、`flex-between`、`section-py`、`container`；新的通用组合可追加到 `uno.config.ts` 的 `shortcuts`，不在组件里重复拼长串类名。
- 交互状态用 `hover:`、`focus-visible:`、`active:`、`disabled:`、`group` / `group-hover:`、`peer` 表达；响应式用 `sm:`、`md:`、`lg:` 及 arbitrary variants（`max-md:`、`max-[400px]:`）。
- 条件类名通过模板字符串拼装（如 `className={`base ${playing ? 'is-playing' : ''}`}`），能用 `group` / 状态原子类时优先不用自定义状态类。

### 例外（允许写 CSS 的情况）

仅当 UnoCSS 无法表达或强行原子化会显著降低可维护性时，才允许写 CSS，并在代码注释中说明原因：

- 复杂伪元素（`::-webkit-scrollbar`、自定义 `::selection`）、多段 keyframes 动画。
- `@supports` 兼容回退、跨组件全局重置（如 Ant Design 覆盖）。
- 需要由父级状态选择器批量影响多个后代且无法用 `group-*` 完成的复杂联动。

例外 CSS 的放置要求：放在对应组件同级的独立 `.css` 文件（文件名与组件一致），由组件自行 import；**禁止**继续把新组件样式追加到 `pages/index/index.css`、`pages/profile/index.css` 这类整页大 CSS 文件中。

### 存量样式处理

- `apps/web/src/components/Toast.css`、`Tooltip.css`、`pages/index/index.css`、`pages/profile/index.css` 属于既有写法，不作为新代码范例。
- 后续改动到这些文件所在组件时，顺手把该组件新增/修改的样式改用 UnoCSS；纯存量样式不要求一次性全量迁移。
