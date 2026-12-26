# ---- 构建阶段：安装依赖并编译 ----
FROM node:24-slim AS build

WORKDIR /repo

RUN corepack enable

# 先拷贝清单文件以利用 Docker 层缓存
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
COPY apps/server/package.json apps/server/

RUN pnpm install --frozen-lockfile

# 拷贝源码并构建（shared 必须先于 server，见 design D3）
COPY packages/shared packages/shared
COPY apps/server apps/server

RUN pnpm --filter @personal-profile/shared build
RUN pnpm --filter @personal-profile/server build

# 导出自包含产物：pnpm v10 需 --legacy 或全局注入配置，本项目选 --legacy（见 design D7）
RUN pnpm --filter @personal-profile/server deploy --prod --legacy /out

# ---- 运行阶段：仅含生产依赖与编译产物（不含 .env、初始密码与 data 目录）----
FROM node:24-slim AS runtime

WORKDIR /app

COPY --from=build /out ./

ENV NODE_ENV=production
ENV PORT=3001

EXPOSE 3001
VOLUME ["/app/data"]

CMD ["node", "dist/main.js"]
