/** 约定式路由虚拟模块类型声明（vite-plugins/conventional-routes.ts 生成） */
declare module 'virtual:conventional-routes' {
  import type { ComponentType, LazyExoticComponent } from 'react';

  export interface ConventionalRoute {
    /** 路由路径：'/' 或 '/<目录名>' */
    path: string;
    /** 懒加载的页面组件 */
    element: LazyExoticComponent<ComponentType>;
  }

  export const routes: ConventionalRoute[];
}
