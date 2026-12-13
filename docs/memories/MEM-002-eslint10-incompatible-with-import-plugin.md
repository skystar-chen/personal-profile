# MEM-002: ESLint 10 与 eslint-plugin-import 不兼容

> 踩坑次数: 1 | 状态: 待观察
>
> **TL;DR**: ESLint 10 会让 `eslint-plugin-import` 在执行 `import/order` 修复时崩溃（`sourceCode.getTokenOrCommentBefore is not a function`）。当前锁定 ESLint 9。

## 踩坑记录

### 第 1 次 — 2026-12-13 16:35 左右

- **现象**: `pnpm lint` 直接抛 `TypeError: sourceCode.getTokenOrCommentBefore is not a function`，ESLint 无法运行
- **根因**: 安装时 ESLint 装到 10.x，而 `eslint-plugin-import`（2.x）仅支持到 ESLint 9，其 `import/order` 规则使用的 API 在 ESLint 10 中已移除
- **处理**: 固定 `eslint@^9` + `@eslint/js@^9`

## 教训

1. 升级 ESLint 大版本前，先确认全部插件（尤其 eslint-plugin-import）的 peer 兼容范围
2. peer dependency 警告不能无视——该警告在安装时已出现，事后被证明是真实故障
