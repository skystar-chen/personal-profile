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
export declare const CONVENTIONAL_ROUTES_MODULE_ID = "virtual:conventional-routes";
/** 扫描 pages 目录，返回路由 path 列表（'/' 或 '/<name>'） */
export declare function scanPagePaths(pagesDir: string): string[];
export declare function conventionalRoutesPlugin(): Plugin;
