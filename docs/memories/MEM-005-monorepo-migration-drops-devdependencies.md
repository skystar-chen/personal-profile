# MEM-005: 单仓迁移 monorepo 时 devDependencies 搬丢导致钩子失效

> 踩坑次数: 1 | 状态: 待观察
>
> **TL;DR**: 把单包项目迁移为 pnpm workspace 时，纯手工重写 package.json 容易漏搬 devDependencies（本次漏了 `@commitlint/cli` / `@commitlint/config-angular`），导致 husky 钩子静默失效。**迁移后必须核对原依赖清单并实际触发一次相关钩子验证。**

## 踩坑记录

### 第 1 次 — 2026-12-15 上午

- **现象**: 用户审查迁移 diff 时发现根 package.json 缺少 `@commitlint/cli` / `@commitlint/config-angular`（原单包 devDependencies 中存在）
- **根因**: monorepo 迁移采用「手工重写根 package.json + 手工裁剪 apps/web/package.json」，按功能分组搬运依赖时遗漏了 commitlint 两个包；`.husky/commit-msg` 执行 `pnpm exec commitlint --edit "$1"`，依赖缺失后每次 commit 都会失败
- **险情**: 此前验证只跑了 lint / typecheck / build，没有实际执行过 git commit，所以钩子失效未被暴露——**依赖「被间接使用」的工具链，无法被构建型验证覆盖**
- **处理**: 两个包补回根 package.json（commitlint 属于仓库级工程化，放根），`pnpm install` 后正反双向测试：`echo "feat: test" | pnpm exec commitlint` 通过、`echo "bad message"` 被拒（exit 1），确认校验生效

## 教训

1. 迁移 package.json 时，用 `pnpm ls` 或对照原文件逐项核对 devDependencies，不要凭记忆分组搬运
2. 验证矩阵必须覆盖「实际触发钩子」：commit-msg 钩子要真的试 commit，pre-push 要真的试 push
3. 工程化工具（commitlint / husky / lint-staged / eslint 等仓库级配置）归属 workspace root，迁移时优先搬运这一组
