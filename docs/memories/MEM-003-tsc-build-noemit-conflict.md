# MEM-003: tsc -b --noEmit 与 composite 引用冲突

> 踩坑次数: 1 | 状态: 待观察
>
> **TL;DR**: `typecheck` 脚本用 `tsc -b --noEmit` 会报 TS6310（被引用的 composite 项目不能禁用 emit）。正确写法是 `tsc -b`。

## 踩坑记录

### 第 1 次 — 2026-12-13 16:38 左右

- **现象**: `pnpm typecheck` 报 `error TS6310: Referenced project 'tsconfig.node.json' may not disable emit`
- **根因**: 本项目 tsconfig 使用 `references` 引用 composite 项目，`tsc -b` 模式下 `--noEmit` 会传导给被引用项目并与其 `composite` 约束冲突
- **处理**: `typecheck` 脚本改为 `tsc -b`

## 教训

1. 项目引用（project references）模式下，emit 控制权在被引用项目的自身配置，不要在命令行强加 `--noEmit`
2. `tsc --noEmit`（单项目）与 `tsc -b`（构建模式）语义不同，不能混用参数习惯
