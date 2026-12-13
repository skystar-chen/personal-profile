# MEM-004: Node 版本文件与工具链 engines 要求不匹配

> 踩坑次数: 1 | 状态: 待观察
>
> **TL;DR**: 升级含原生/新 Node 特性的工具链后，必须同步检查 `.nvmrc`/`.node-version`/`package.json#engines` 是否满足全部工具的 engines 要求，否则 CI（按 nvmrc 装旧 Node）会在 `pnpm install --frozen-lockfile` 报 `ERR_PNPM_UNSUPPORTED_ENGINE`。

## 踩坑记录

### 第 1 次 — 2026-12-13 18:30 左右（CI 首次运行）

- **现象**: CI 在 `pnpm install --frozen-lockfile` 步骤失败：`ERR_PNPM_UNSUPPORTED_ENGINE`，`lint-staged@17.7.0` 要求 Node `>=22.22.1`，实际 `v22.17.1`
- **根因**: 搭建工程化时安装的 `lint-staged@17`（要求 ≥22.22.1）、`stylelint@18`（要求 ≥22.22.2）提升了 Node 下限，但 `.nvmrc`（22.17.1）与 `package.json#engines`（>=22.12.0）没同步。本地 Node 是 22.23.4 所以没暴露
- **处理**:
  1. `.nvmrc` / `.node-version` 升到 `22.23.4`（与本地完全一致）
  2. `package.json#engines.node` 收紧为 `>=22.22.1`（工具链中最高要求，check-node 脚本自动跟随）
  3. AGENTS.md 项目速览同步更新

## 教训

1. 每次新增/升级 devDependencies 后，用 `pnpm why <pkg>` 或读 `node_modules/<pkg>/package.json` 的 engines 字段核对 Node 下限
2. 三个版本声明源（`.nvmrc`、`.node-version`、`engines.node`）必须一起改；本地 Node 应与 `.nvmrc` 保持一致，避免「本地能跑 CI 挂」
3. `engines` 收紧到工具链最高要求比放宽到最低要求更安全——低版本在安装期就明确失败，而不是运行期出现诡异问题
