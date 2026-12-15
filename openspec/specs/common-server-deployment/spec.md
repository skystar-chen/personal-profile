# common-server-deployment Specification

## Purpose

定义 server 的容器化部署契约：多阶段构建产出的镜像仅含生产依赖，镜像内进程直接可运行，不依赖源码、构建工具或 devDependencies。

## Requirements

### Requirement: 容器镜像仅含生产依赖

项目 SHALL 提供多阶段 Dockerfile：构建阶段完成依赖安装与编译，运行阶段 MUST 仅包含 server 编译产物、其生产依赖（含 workspace 包 shared 的编译产物）与 `.env` 类运行时文件；源码、devDependencies MUST NOT 出现在运行阶段镜像中。

#### Scenario: 构建镜像并运行

- **WHEN** 在仓库根执行 `docker build -f apps/server/Dockerfile .` 构建镜像并以默认参数运行容器
- **THEN** 容器内服务进程启动，`GET /api/health` 返回 HTTP 200

#### Scenario: 验证运行阶段无构建依赖

- **WHEN** 检查运行阶段镜像内容
- **THEN** 不存在 TypeScript 编译器与 devDependencies 包，存在 `@personal-profile/shared` 的编译产物

### Requirement: 独立产物导出命令

项目 SHALL 支持通过 `pnpm deploy --prod` 将 server 及其生产依赖导出为自包含目录，导出目录 MUST 能脱离 workspace 直接以 `node dist/main.js` 启动。

#### Scenario: 本地导出独立产物

- **WHEN** 在仓库根执行 pnpm deploy 导出命令
- **THEN** 生成的导出目录内包含 server 编译产物、shared 编译产物与精简后的 node_modules，且在该目录内以 `node dist/main.js` 启动后 `/api/health` 返回 HTTP 200
