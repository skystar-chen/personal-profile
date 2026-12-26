# common-web-conventional-routes Specification

## Purpose

前端约定式路由（common-web-conventional-routes）：以 vite 虚拟模块按 `src/pages` 目录约定自动生成 react-router 路由配置，新增页面只需建目录、无需手写路由表；提供根路径重定向与未匹配路由兜底。

## Requirements

### Requirement: 目录约定生成路由

构建系统 SHALL 扫描 `apps/web/src/pages` 下的一级目录，将每个包含 `index.tsx` 的目录映射为一条路由：目录名即路由 path（下划线开头目录除外），路径索引目录 `pages/index/index.tsx` 映射为根路径 `/`；生成的路由配置 SHALL 通过 vite 虚拟模块 `virtual:conventional-routes` 供 `App.tsx` 消费。

#### Scenario: 现有页面生成路由

- **WHEN** `src/pages/profile/index.tsx` 存在且执行 vite 构建
- **THEN** 虚拟模块输出包含 `path: '/profile'` 的路由配置项

#### Scenario: 根路径映射

- **WHEN** `src/pages/index/index.tsx` 存在
- **THEN** 虚拟模块输出包含 `path: '/'` 的路由配置项，访问网站根路径时渲染 AI 对话页

#### Scenario: 无 index 文件不生成路由

- **WHEN** `src/pages/demo/` 目录存在但目录内无 `index.tsx`
- **THEN** 虚拟模块输出中不存在 path 为 `/demo` 的路由配置项

### Requirement: 路由兜底

应用 SHALL 将未匹配路由重定向到根路径；根路径 SHALL 渲染 AI 对话页（`pages/index`）；`/profile` SHALL 渲染个人简介页（`pages/profile`），页面业务逻辑与原有九区块、Footer 备案信息保持一致。

#### Scenario: 未匹配路径兜底

- **WHEN** 访客访问 `/not-exist` 路径
- **THEN** 页面重定向到根路径并渲染 AI 对话页

#### Scenario: 个人简介页面路径

- **WHEN** 访客访问 `/profile` 路径
- **THEN** 页面渲染个人简介页内容，包含九个区块与 Footer 备案信息

### Requirement: 路由懒加载兜底

约定式路由生成的页面组件以懒加载方式挂载，`App.tsx` SHALL 为每条路由包裹 `Suspense`，其 `fallback` SHALL 呈现 `RouteLoading` 全屏状态页（视觉与行为契约见 `page-profile-status-screens`）；`fallback` 不得再使用纯文本「加载中…」。

#### Scenario: 路由 chunk 加载中呈现状态页

- **WHEN** 访客访问任一约定式路由且页面 chunk 尚未加载完成
- **THEN** 页面呈现 `RouteLoading` 全屏状态页而非纯文本「加载中…」

#### Scenario: chunk 加载完成后呈现页面

- **WHEN** 路由页面 chunk 加载完成
- **THEN** `Suspense` 兜底替换为对应页面内容
