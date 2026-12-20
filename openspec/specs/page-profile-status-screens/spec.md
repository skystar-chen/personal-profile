# page-profile-status-screens Specification

## Purpose

个人简介首页在首屏数据加载中、路由懒加载兜底与接口请求失败时呈现的三个全屏状态页：加载过渡页（PageLoading）、路由加载页（RouteLoading）与错误态页（PageError），与就绪态首页共用天蓝环境光背景，保证状态切换视觉连续。

## Requirements

### Requirement: 首屏加载过渡页

首页在 `GET /api/profile` 请求进行中 SHALL 呈现全屏加载过渡页：背景 SHALL 与就绪态首页一致的天蓝环境光（四段径向柔光叠加 `--color-bg-page`）；中央 SHALL 呈现旋转天蓝渐变弧环围绕的品牌星芒徽标；下方 SHALL 呈现「正在加载个人简介」文案、三点跳动指示、流光进度条与 `SPARK OF STARS` 副标。

#### Scenario: 加载页视觉元素完整呈现

- **WHEN** 页面处于 loading 阶段且请求尚未返回
- **THEN** 页面呈现天蓝环境光背景、旋转弧环、星芒徽标、「正在加载个人简介」文案、三点跳动、流光进度条与 `SPARK OF STARS` 副标

#### Scenario: 加载页无障碍语义

- **WHEN** 页面处于 loading 阶段
- **THEN** 加载页容器带有 `role="status"`、`aria-live="polite"` 与 `aria-label="正在加载个人简介"`

#### Scenario: 减弱动态效果下降级

- **WHEN** 系统开启 prefers-reduced-motion 且页面处于 loading 阶段
- **THEN** 弧环停止旋转、星芒徽标停止缩放呼吸、三点保持静态半透明、流光进度条不渲染、背景星芒保持静态

### Requirement: 路由懒加载兜底页

路由懒加载 Suspense fallback SHALL 呈现 `RouteLoading` 全屏状态页：与首屏加载过渡页共用同一加载场景（天蓝环境光背景、旋转弧环、星芒徽标、三点跳动、流光进度条、`SPARK OF STARS` 副标），文案为「页面加载中」；容器 SHALL 带 `role="status"`、`aria-live="polite"` 与 `aria-label="页面加载中"`。

#### Scenario: 路由 chunk 加载中呈现状态页

- **WHEN** 页面 chunk 尚未加载完成且 Suspense 处于兜底状态
- **THEN** 页面呈现「页面加载中」文案、旋转弧环、星芒徽标、三点跳动、流光进度条与 `SPARK OF STARS` 副标

#### Scenario: 路由加载页无障碍语义

- **WHEN** Suspense 处于兜底状态
- **THEN** 兜底容器带有 `role="status"`、`aria-live="polite"` 与 `aria-label="页面加载中"`

### Requirement: 错误态类型区分

`GET /api/profile` 请求失败时，错误态页 SHALL 依据错误对象 `kind` 字段呈现对应图标、标题与引导语：`not-found` 呈现「内容走丢了」、`client` 呈现「请求未能完成」、`server` 呈现「服务开小差了」、`timeout` 呈现「响应超时」、`network` 呈现「网络连接异常」。

#### Scenario: 404 错误呈现

- **WHEN** 接口返回 404 且页面进入 error 阶段
- **THEN** 错误态页标题为「内容走丢了」，副文案为「资源不存在」，状态徽标为 `HTTP 404`，图标为文档感叹号线性图标

#### Scenario: 5xx 错误呈现

- **WHEN** 接口返回 500 且页面进入 error 阶段
- **THEN** 错误态页标题为「服务开小差了」，副文案为「服务暂时不可用，请稍后重试」，状态徽标为 `HTTP 500`，图标为服务器线性图标

#### Scenario: 超时错误呈现

- **WHEN** 请求超过 10 秒超时且页面进入 error 阶段
- **THEN** 错误态页标题为「响应超时」，副文案为「请求超时，请检查网络后重试」，状态徽标为「请求超时」，图标为时钟线性图标

#### Scenario: 网络错误呈现

- **WHEN** 请求发生网络错误（无 HTTP 响应）且页面进入 error 阶段
- **THEN** 错误态页标题为「网络连接异常」，副文案为「网络请求失败，请稍后重试」，状态徽标为「网络异常」，图标为断网云朵线性图标

#### Scenario: 其他 4xx 错误呈现

- **WHEN** 接口返回 404 与 5xx 之外的其他 4xx 状态码
- **THEN** 错误态页标题为「请求未能完成」，副文案为「网络请求失败，请稍后重试」，状态徽标为 `HTTP <状态码>`

### Requirement: 错误态页视觉与交互

错误态页 SHALL 呈现全屏天蓝环境光背景与玫红柔光晕，中央 SHALL 呈现毛玻璃卡片：顶部细光线、玫红玻璃底错误图标徽章、标题、统一错误文案、引导语、状态徽标与带刷新图标的「重新加载」主按钮；点击「重新加载」SHALL 回到 loading 阶段并重新发起请求；页面容器 SHALL 带 `role="alert"`。

#### Scenario: 错误态卡片元素完整呈现

- **WHEN** 页面处于 error 阶段
- **THEN** 页面呈现天蓝环境光背景、玫红柔光晕、毛玻璃卡片、错误图标徽章、标题、错误文案、引导语、状态徽标与「重新加载」按钮

#### Scenario: 点击重新加载恢复

- **WHEN** 访客在错误态页点击「重新加载」按钮且接口恢复正常
- **THEN** 页面先回到 loading 阶段，接口返回成功后呈现就绪态九个区块

#### Scenario: 错误页无障碍语义

- **WHEN** 页面处于 error 阶段
- **THEN** 错误页容器带有 `role="alert"`

#### Scenario: 减弱动态效果下降级

- **WHEN** 系统开启 prefers-reduced-motion 且页面处于 error 阶段
- **THEN** 错误图标徽章停止上下浮动，卡片与背景星芒保持静态呈现

### Requirement: 状态切换过渡

首页在 loading、error、ready 三种阶段之间切换 SHALL 以淡入淡出过渡，且同一时刻只呈现一个阶段的全屏内容。

#### Scenario: 加载到就绪的过渡

- **WHEN** 请求成功且页面从 loading 阶段切换到 ready 阶段
- **THEN** 加载页淡出、就绪态页面淡入，无布局跳变
