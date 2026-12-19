# common-web-http-client Specification

## Purpose

前端 HTTP 客户端（common-web-http-client）：基于 axios 的统一实例封装（baseURL `/api`、超时、统一错误拦截），配合 vite dev proxy 将 `/api` 转发到后端，为页面数据请求提供唯一出口。

## Requirements

### Requirement: axios 实例封装

前端 SHALL 提供 `src/api/request.ts` 作为唯一 HTTP 出口：基于 axios 创建实例，baseURL 为 `/api`，超时 10 秒；响应拦截器 SHALL 统一处理非 2xx 响应，将 HTTP 层错误转换为携带状态码与统一提示文案的错误对象抛出，业务代码不得直接实例化新的 axios 实例。

#### Scenario: 请求携带统一配置

- **WHEN** 页面通过封装实例发起 `GET /profile` 请求
- **THEN** 实际请求 URL 为 `/api/profile`，请求超时时间为 10 秒

#### Scenario: 非 2xx 统一处理

- **WHEN** 接口返回 500 状态码
- **THEN** 拦截器抛出携带状态码 500 与统一提示文案的错误对象，调用方可捕获并呈现错误态

### Requirement: vite dev 代理转发

开发环境下 vite dev server SHALL 将 `/api` 前缀请求代理转发到 `http://localhost:3001`；生产环境构建产物 SHALL 不包含代理配置（由部署层决定实际后端地址）。

#### Scenario: 开发环境转发

- **WHEN** 开发环境下前端发起 `/api/profile` 请求
- **THEN** 请求被 vite dev server 转发到 `http://localhost:3001/profile` 并返回数据
