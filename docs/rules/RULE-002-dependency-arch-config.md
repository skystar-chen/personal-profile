# RULE-002: 依赖平台架构配置

> 来源: 主动申明（部署需求）+ MEM-001 固化 | 优先级: 最高
>
> **触发场景**: 改动 `package.json` / `.npmrc` / lockfile、新增或升级含原生绑定的包时必读。
>
> **TL;DR**: `supportedArchitectures` 必须 `["current", "linux"]`；禁止 overrides 映射与绑定直接依赖；lockfile 必须随代码提交。

## 详细规范

本项目需要同时支持 Windows 本地开发与 Linux (x64/glibc) 线上部署，依赖配置必须保持双平台兼容：

1. `package.json` 的 `pnpm.supportedArchitectures` 必须使用 `["current", "linux"]` 写法（os/cpu/libc 同理）：
   - `current` 保证本地开发可用
   - `linux` (x64/glibc) 供线上部署环境使用
2. **禁止**只写 `["linux"]` —— 会导致 Windows 本地缺少原生绑定、dev 无法启动（见 MEM-001，已踩坑两次）
3. **禁止**恢复 `pnpm.overrides` 中 `@oxc-parser/binding-win32-x64-msvc → binding-linux-x64-gnu` 的映射 —— 它是为已删除的冗余 win32 直接依赖打的补丁，恢复会再次弄坏 Windows 开发
4. **不要**添加 `@oxc-parser/binding-win32-x64-msvc` 等平台原生绑定为直接依赖，原生绑定由工具链自动解析
5. `pnpm-lock.yaml` 变更必须随代码一起提交，CI 使用 `--frozen-lockfile` 安装，不一致会直接失败
6. 若部署环境为 Alpine (musl)，需在 os/libc 列表补充对应项（当前按 glibc 配置）
