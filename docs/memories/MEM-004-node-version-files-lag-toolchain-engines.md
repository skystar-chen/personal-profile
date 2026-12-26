# MEM-004: Node 版本文件与工具链 engines 要求不匹配

> 踩坑次数: 3 | 状态: 待观察
>
> **TL;DR**: 升级含原生/新 Node 特性的工具链后，必须同步检查 `.nvmrc`/`.node-version`/`package.json#engines` 是否满足全部工具的 engines 要求，否则 CI（按 nvmrc 装旧 Node）会在 `pnpm install --frozen-lockfile` 报 `ERR_PNPM_UNSUPPORTED_ENGINE`。另：若部署到托管平台（腾讯 EdgeOne），Node 版本还必须是**平台预装白名单**内的版本，否则构建期直接 `Switching error: Failed to switch to Node.js X`。

## 踩坑记录

### 第 1 次 — 2026-12-13 18:30 左右（CI 首次运行）

- **现象**: CI 在 `pnpm install --frozen-lockfile` 步骤失败：`ERR_PNPM_UNSUPPORTED_ENGINE`，`lint-staged@17.7.0` 要求 Node `>=22.22.1`，实际 `v22.17.1`
- **根因**: 搭建工程化时安装的 `lint-staged@17`（要求 ≥22.22.1）、`stylelint@18`（要求 ≥22.22.2）提升了 Node 下限，但 `.nvmrc`（22.17.1）与 `package.json#engines`（>=22.12.0）没同步。本地 Node 是 22.23.4 所以没暴露
- **处理**:
  1. `.nvmrc` / `.node-version` 升到 `22.23.4`（与本地完全一致）
  2. `package.json#engines.node` 收紧为 `>=22.22.1`（工具链中最高要求，check-node 脚本自动跟随）
  3. AGENTS.md 项目速览同步更新

### 第 2 次 — 2026-12-19 22:41（腾讯 EdgeOne Makers 首次部署）

- **现象**: EdgeOne 构建日志 `Switching node version` → `Switching error: Failed to switch to Node.js 22.23.4. You can find preinstalled version in 'Project settings - Node.js Version'.` → `Build error`
- **根因**: 提交 `f973878` 新增的 `edgeone.json` 写了 `{"nodeVersion": "22.23.4"}`，而 EdgeOne Makers **只支持预装版本**（14.21.3 / 16.20.2 / 18.20.4 / 20.18.0 / 22.11.0 / 22.17.1 / 22.21.1 / 24.5.0 / 24.11.0 / 24.18.0），不会按 `.nvmrc` 下载非预装版本（官方文档描述与实际行为不符）；且 `edgeone.json#nodeVersion` 优先级高于控制台设置，改控制台也救不回来
- **选型**: 预装列表中同时满足 `lint-staged@17.7.0`（≥22.22.1）、`stylelint@18.2.0`（^22.22.2 || ^24.15.0）、`vite@8.4.2`（^20.19.0 || >=22.12.0）、`better-sqlite3@12.11.1`（20.x~26.x）的**只有 24.18.0**（22.21.1 低于 22.22.1/22.22.2，不能用）
- **处理**:
  1. `.nvmrc` / `.node-version` → `24.18.0`（与平台预装版本对齐，本地与 CI 一致）
  2. 重写 `edgeone.json`：`nodeVersion: 24.18.0`、`installCommand: pnpm install --frozen-lockfile --filter @personal-profile/web...`（只装 shared+web，避开 server 的 better-sqlite3 原生依赖）、`buildCommand: pnpm --filter @personal-profile/shared build && pnpm --filter @personal-profile/web build`、`outputDirectory: apps/web/dist`
  3. 用 Node 24.18.0 在干净副本完整模拟 EdgeOne 流程验证通过（install / check-node / build / typecheck / lint / lint:style / server 冒烟）
  4. 根 `package.json#engines.node` 保持 `>=22.22.1`（24.18.0 满足，下限仍代表工具链真实最低要求）

### 第 3 次 — 2026-12-22 17:25 左右（AI 功能安装依赖后）

- **现象**: 在默认 shell（Node 22.23.4）中运行 `node -e "require('better-sqlite3')"` 报 `ERR_DLOPEN_FAILED`：`better_sqlite3.node was compiled against a different Node.js version using NODE_MODULE_VERSION 137. This version of Node.js requires NODE_MODULE_VERSION 127`。
- **根因**: 项目 `.nvmrc` 锁定 Node 24.18.0，`pnpm install` 在 Node 24 下为 better-sqlite3 准备了 ABI 137 的原生产物；但工具 shell 默认 PATH 命中了 Node 22.23.4，版本与项目要求不一致。
- **处理**: 执行 node/pnpm 命令前先切换 PATH 到 Node 24（`~/.nvm/versions/node/v24.19.0/bin`），后续 install、test、build、server 启动全部使用 Node 24，验证通过。

## 教训

1. 每次新增/升级 devDependencies 后，用 `pnpm why <pkg>` 或读 `node_modules/<pkg>/package.json` 的 engines 字段核对 Node 下限
2. 三个版本声明源（`.nvmrc`、`.node-version`、`engines.node`）必须一起改；本地 Node 应与 `.nvmrc` 保持一致，避免「本地能跑 CI 挂」
3. `engines` 收紧到工具链最高要求比放宽到最低要求更安全——低版本在安装期就明确失败，而不是运行期出现诡异问题
4. 改 Node 版本前先看**部署平台的预装版本白名单**（EdgeOne Makers：14.21.3 / 16.20.2 / 18.20.4 / 20.18.0 / 22.11.0 / 22.17.1 / 22.21.1 / 24.5.0 / 24.11.0 / 24.18.0）；本地能跑 ≠ 平台能切，且 `edgeone.json#nodeVersion` 会覆盖控制台设置
5. 排查平台构建失败先看构建日志第一行「Switching node version」之后的报错，不要一上来怀疑依赖或代码
