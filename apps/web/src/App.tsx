import { Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { routes } from 'virtual:conventional-routes';

import { RouteLoading } from '@/components/StatusScreens';
import ToastHost from '@/components/ToastHost';

/** 约定式路由：路由表由 vite 插件按 src/pages 目录约定生成（common-web-conventional-routes） */
const App = () => {
  return (
    <BrowserRouter>
      <Routes>
        {routes.map((route) => (
          <Route
            key={route.path}
            path={route.path}
            element={
              <Suspense fallback={<RouteLoading />}>
                <route.element />
              </Suspense>
            }
          />
        ))}
        {/* 未匹配路径兜底：重定向到根路径（AI 对话主页），/profile 为个人简介页 */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <ToastHost />
    </BrowserRouter>
  );
};

export default App;
