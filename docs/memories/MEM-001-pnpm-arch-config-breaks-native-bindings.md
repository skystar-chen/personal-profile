# MEM-001: pnpm 平台架构配置导致 Windows 原生绑定缺失

> 踩坑次数: 2 | 状态: 已固化为 RULE-002
>
> **TL;DR**: `supportedArchitectures` 只写 `["linux"]` 或存在 win32→linux overrides 时，Windows 本地 dev 启动即报 `Cannot find native binding`。修复：改为 `["current", "linux"]` 并删除 overrides / 绑定直接依赖。
>
> 另见 MEM-004（Node 版本与工具链 engines 不匹配，属同族「依赖环境」问题）。

## 踩坑记录

### 第 1 次 — 2026-12-13 上午

- **现象**: `pnpm dev` 启动失败，`rolldown` 报 `Cannot find native binding @rolldown/binding-win32-x64-msvc`
- **根因**: `package.json` 中 `pnpm.supportedArchitectures` 只写 `["linux"]`（2026-05-03 为 Linux 生产构建所加），pnpm 在任何平台都排除当前平台绑定；另有 overrides 把 win32 绑定映射为 linux 绑定
- **处理**: 删除 Linux 专属配置与 overrides，删除冗余的 `@oxc-parser/binding-win32-x64-msvc` 直接依赖，重装依赖

### 第 2 次 — 2026-12-13 16:47

- **现象**: 同样报错复发，这次是 `oxc-parser` 找不到 win32 绑定（连 wasm 兜底都没有）
- **根因**: 上次修复未提交，被还原；Linux 配置与冗余绑定依赖全部回滚
- **处理**: 再次执行同样清理；随后用户澄清部署环境需要 Linux 绑定，最终固化为 RULE-002 的 `["current", "linux"]` 兼容写法

## 教训

1. 修复后应尽快提交，避免被还原后重复踩坑
2. `supportedArchitectures` 语义是「白名单排除制」，写 `["linux"]` 等于「只装 linux」——多平台需求必须并列 `current`
3. overrides 平台映射 hack 只在存在对应直接依赖时有意义，删依赖时必须同步删 override
