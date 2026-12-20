# MEM-006: git pull 后 shared 包 dist 过期导致 TS 报「无导出成员」

> 踩坑次数: 1 | 状态: 待观察
>
> **TL;DR**: `packages/shared` 是带编译产物（`dist/`，已被 gitignore）的纯类型包，`pnpm dev` / `pnpm typecheck` 不会自动重编译它；`git pull` 更新了 `packages/shared/src` 后必须手动 `pnpm --filter @personal-profile/shared build`，否则 server 侧报 TS2305 找不到新导出的类型。

## 踩坑记录

### 第 1 次 — 2026-12-20 14:55 左右

- **现象**: `git pull` 后运行 `pnpm dev` / `pnpm -r typecheck`，`apps/server` 报一片 TS2305：
  `Module '"@personal-profile/shared"' has no exported member 'ResumeProfile' / 'BasicInfo' / ...`
- **根因**: `packages/shared/package.json` 的 `types` 指向 `./dist/index.d.ts`，而 `dist/` 被 gitignore；本次拉取更新了 `packages/shared/src/index.ts`（新增简历相关类型），但本机 `dist` 还是 12-15 的旧产物。`dev` / `typecheck` 脚本没有前置构建 shared，于是 server 读到旧的 `.d.ts`。
- **处理**: `pnpm --filter @personal-profile/shared build` 重新编译，随后 `pnpm -r typecheck` 全绿、`nest build` 通过。

## 教训

1. 改完或拉到 `packages/shared/src` 的变更后，先跑一次 `pnpm --filter @personal-profile/shared build`（或根目录 `pnpm build`，会按拓扑序先编 shared）。
2. 报「has no exported member」但源码里明明有导出时，先怀疑引用方读到的是过期 `dist` 产物，而不是代码写错。
