import fs from 'fs';
import path from 'path';

import type { Plugin } from 'vite';

/**
 * 约定式路由 vite 插件：扫描 src/pages 下一级目录，将含 index.tsx 的目录映射为路由。
 *
 * 约定：
 * - pages/<name>/index.tsx  →  path /<name>
 * - pages/index/index.tsx   →  path /（根路径）
 * - 下划线开头目录（如 _components）不生成路由
 *
 * 生成虚拟模块 virtual:conventional-routes，导出 routes 数组（懒加载组件）。
 * 组件加载基于 import.meta.glob，dev 与 build 双模式均由 vite 转换，无需区分环境。
 */

export const CONVENTIONAL_ROUTES_MODULE_ID = 'virtual:conventional-routes';
const RESOLVED_MODULE_ID = `\0${CONVENTIONAL_ROUTES_MODULE_ID}`;

/** glob 模式：一层 pages 目录下的 index.tsx，排除下划线开头目录 */
const GLOB_PATTERN = "['/src/pages/*/index.tsx', '!/src/pages/_*/index.tsx']";

/** 扫描 pages 目录，返回路由 path 列表（'/' 或 '/<name>'） */
export function scanPagePaths(pagesDir: string): string[] {
  if (!fs.existsSync(pagesDir)) {
    return [];
  }

  return fs
    .readdirSync(pagesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .filter((entry) => !entry.name.startsWith('_'))
    .filter((entry) => fs.existsSync(path.join(pagesDir, entry.name, 'index.tsx')))
    .map((entry) => (entry.name === 'index' ? '/' : `/${entry.name}`))
    .sort();
}

/** 由路由 path 还原 pages 目录名 */
function pageDirName(routePath: string): string {
  return routePath === '/' ? 'index' : routePath.slice(1);
}

function generateModule(pagePaths: string[]): string {
  const entries = pagePaths
    .map((routePath) => {
      const dirName = pageDirName(routePath);
      return `  { path: '${routePath}', element: lazy(modules['/src/pages/${dirName}/index.tsx']) },`;
    })
    .join('\n');

  return `import { lazy } from 'react';

const modules = import.meta.glob(${GLOB_PATTERN});

export const routes = [
${entries}
];
`;
}

export function conventionalRoutesPlugin(): Plugin {
  let pagesDir = '';

  const invalidate = (
    server: {
      moduleGraph: {
        getModuleById: (id: string) => unknown;
        invalidateModule: (mod: never) => void;
      };
    },
    file: string
  ) => {
    if (!file.startsWith(pagesDir)) {
      return;
    }
    const mod = server.moduleGraph.getModuleById(RESOLVED_MODULE_ID);
    if (mod) {
      server.moduleGraph.invalidateModule(mod as never);
    }
  };

  return {
    name: 'conventional-routes',
    configResolved(config) {
      pagesDir = path.join(config.root, 'src', 'pages');
    },
    resolveId(id) {
      if (id === CONVENTIONAL_ROUTES_MODULE_ID) {
        return RESOLVED_MODULE_ID;
      }
      return null;
    },
    load(id) {
      if (id !== RESOLVED_MODULE_ID) {
        return null;
      }
      return generateModule(scanPagePaths(pagesDir));
    },
    configureServer(server) {
      // pages 目录变化时使虚拟模块失效，触发重新扫描
      server.watcher.add(pagesDir);
      server.watcher.on('add', (file) => invalidate(server, file));
      server.watcher.on('unlink', (file) => invalidate(server, file));
      server.watcher.on('addDir', (file) => invalidate(server, file));
      server.watcher.on('unlinkDir', (file) => invalidate(server, file));
    },
  };
}
