# MEM-008: Vite 开发环境直接消费 shared 的 CJS 运行时常量报「no exported member」

> 踩坑次数: 1 | 状态: 待观察
>
> **TL;DR**: `@personal-profile/shared` 的编译产物是 CommonJS，Vite 开发服务器不会自动把 workspace 链接包纳入依赖预构建；前端一旦在运行时 import 其中的常量（此前 web 只 import 类型，类型会被擦除），页面会报 `does not provide an export named ...` 并白屏。在 `apps/web/vite.config.ts` 配置 `optimizeDeps.include: ['@personal-profile/shared']` 即可，生产构建不受影响。

## 踩坑记录

### 第 1 次 — 2026-12-22 17:42 左右（AI 对话页接入）

- **现象**: 访问 `/` 白屏，`#root` 为空；Chrome 控制台报错 `SyntaxError: The requested module '/@fs/.../packages/shared/dist/index.js' does not provide an export named 'MAX_ATTACHMENTS_PER_BATCH'`，异常指向 `pages/index/_components/Composer.tsx`。
- **根因**: 新功能让前端首次在运行时从 `@personal-profile/shared` 导入常量（此前 web 只导入类型，Vite 编译时会擦除）。shared 包以 CJS 输出（`module: CommonJS`），Vite dev 将 workspace 依赖直接按 ESM 提供，未走依赖预构建，因此 CJS 的 `exports` 不会被识别为 ESM 命名导出；`pnpm build` 时 Rollup 的 commonjs 插件可正常处理，所以构建与类型检查都不会暴露该问题。
- **处理**:
  1. 在 `apps/web/vite.config.ts` 增加 `optimizeDeps: { include: ['@personal-profile/shared'] }`，让 Vite dev 预构建 shared 的 CJS 产物。
  2. 重启 Vite 后页面正常渲染，`pnpm --filter @personal-profile/web build` 与生产预览均正常。
- **备注**: 另一条路径是让 web 只从 shared 导入类型、常量在前端单独定义；但 shared 的定位包含共享常量，统一用 `optimizeDeps.include` 更彻底。之后若 web 引入新的 workspace CJS 运行时包，同样需要加入 `optimizeDeps.include`。

## 教训

1. 前端从 workspace 包导入**运行时值**（常量、函数）前，确认该包的模块格式；CJS 包在 Vite dev 下需要 `optimizeDeps.include` 或改为 ESM 输出。
2. 类型检查与 `pnpm build` 全绿不代表 Vite dev 正常；改完前端后至少用浏览器打开一次页面并看控制台。
3. 白屏优先查控制台 `SyntaxError: ... does not provide an export named`，这是 CJS/ESM 混用的典型信号。
