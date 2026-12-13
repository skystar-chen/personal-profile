# Personal Profile

A modern personal profile website built with the latest tools and libraries.

## Tech Stack

| Package           | Version |
| ----------------- | ------- |
| React             | 19.2    |
| TypeScript        | 6.0     |
| Vite              | 8.0     |
| Ant Design        | 6.3     |
| @ant-design/icons | 6.2     |
| UnoCSS            | 66.6    |
| React Router      | 7.14    |
| Zustand           | 5.0     |
| ahooks            | 3.9     |
| lodash-es         | 4.18    |

## Getting Started

```bash
# Install dependencies
pnpm install

# Start dev server
pnpm dev

# Type check + production build
pnpm build

# Preview production build
pnpm preview

# Type check only
pnpm typecheck

# Lint JS/TS and CSS
pnpm lint
pnpm lint:style

# Format all files with Prettier
pnpm format
```

## Engineering

代码风格与提交规范参照 `public-product_text-overflow-processor-react` 项目：

| 工具                 | 用途                                                                                                |
| -------------------- | --------------------------------------------------------------------------------------------------- |
| Prettier             | 代码格式化（保存自动格式化，`pnpm format`）                                                         |
| ESLint (flat config) | JS/TS 代码质量检查，含 import 顺序、React Hooks 规则                                                |
| Stylelint            | CSS 代码检查                                                                                        |
| Husky + lint-staged  | pre-commit 时对暂存文件自动格式化并修复 lint 问题                                                   |
| Commitlint (Angular) | commit message 校验：`feat/fix/docs/style/refactor/perf/test/chore/revert/build/ci/types/wip/merge` |
| Husky pre-push       | 推送前执行完整构建                                                                                  |
| CSpell               | VSCode 拼写检查                                                                                     |

## Project Structure

```
src/
├── main.tsx          # Entry point
├── App.tsx           # Router setup (BrowserRouter)
├── pages/
│   └── home/         # Home page
├── store/            # Zustand stores
└── assets/           # Static assets
```

## License

MIT
