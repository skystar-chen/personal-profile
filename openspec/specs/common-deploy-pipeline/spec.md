# common-deploy-pipeline Specification

## Purpose

持续部署契约：后端在 CI 于 main 分支通过且变更命中后端相关路径时由 GitHub Actions 经 SSH 自动重建部署；前端由 EdgeOne Makers 在 main 收到推送时自动部署，通过 main 分支保护使「CI 全绿」成为推送进入 main（从而触发 EdgeOne 部署）的前置条件。

## Requirements

### Requirement: CI 通过后自动部署

部署工作流 SHALL 在 `CI` 工作流于 `main` 分支成功完成（`conclusion == 'success'`）后触发；CI 失败或被取消时 MUST NOT 执行部署。

#### Scenario: CI 成功后触发部署

- **WHEN** 推送到 `main` 的提交触发 `CI` 工作流且其结论为 `success`
- **THEN** 部署工作流被触发并执行部署 job

#### Scenario: CI 失败不部署

- **WHEN** 推送到 `main` 的提交在 `CI` 工作流中失败
- **THEN** 部署工作流不执行部署

### Requirement: 按后端变更路径门控

部署 job SHALL 仅在本次 CI 的变更命中后端相关路径时执行，路径范围 MUST 为：`apps/server/**`、`packages/shared/**`、`pnpm-lock.yaml`、`package.json`、`pnpm-workspace.yaml`、`.nvmrc`、`.npmrc`、`apps/server/Dockerfile`；仅前端或文档变更 MUST 跳过部署。

#### Scenario: 仅前端变更跳过部署

- **WHEN** 本次提交仅修改 `apps/web/**` 与文档文件且 CI 通过
- **THEN** 部署 job 被跳过，服务器后端容器保持不变

#### Scenario: 后端或共享包变更触发部署

- **WHEN** 本次提交修改 `apps/server/**` 或 `packages/shared/**` 且 CI 通过
- **THEN** 部署 job 执行

#### Scenario: 依赖锁文件变更触发部署

- **WHEN** 本次提交修改 `pnpm-lock.yaml` 或 `package.json` 且 CI 通过
- **THEN** 部署 job 执行

### Requirement: 服务器部署步骤

部署 SHALL 通过系统 `ssh` 连接服务器（`SSH_HOST`、`SSH_USER`、`SSH_PRIVATE_KEY` 来自 GitHub Secrets，私钥不得出现在日志中），在 `/opt/personal-profile` 目录依次执行：将 origin 固定为 `https://gh-proxy.com/https://github.com/skystar-chen/personal-profile.git`、`git pull --ff-only`、`docker build -f apps/server/Dockerfile -t personal-profile-server .`、删除旧容器、`docker run -d --name personal-profile-server --restart=always -p 127.0.0.1:3001:3001 personal-profile-server`。

#### Scenario: 正常部署流程

- **WHEN** 部署 job 执行且服务器可达
- **THEN** 服务器代码更新到最新 main 提交，镜像重建，旧容器被新容器替换，容器仅监听 `127.0.0.1:3001`

#### Scenario: git 拉取失败中止部署

- **WHEN** 服务器执行 `git pull --ff-only` 失败
- **THEN** 脚本以非 0 退出码中止，不执行后续 `docker build` 与容器替换

### Requirement: 健康检查与失败处理

部署 SHALL 在启动新容器后轮询 `http://127.0.0.1:3001/api/health` 最多 30 秒（每 2 秒一次），成功返回后输出部署成功；若超时仍失败 MUST 打印新容器最近 50 行日志并以非 0 退出码结束，使部署 job 标记失败。

#### Scenario: 健康检查通过

- **WHEN** 新容器启动后 `/api/health` 返回 HTTP 200
- **THEN** 脚本输出部署成功并以退出码 0 结束

#### Scenario: 健康检查超时失败

- **WHEN** 新容器启动后 30 秒内 `/api/health` 始终未返回 HTTP 200
- **THEN** 脚本打印 `docker logs --tail 50 personal-profile-server` 并以非 0 退出码结束

### Requirement: 旧镜像清理

部署成功后 SHALL 执行 `docker image prune -f` 清理虚悬镜像，避免服务器系统盘被历史镜像占满。

#### Scenario: 部署后清理虚悬镜像

- **WHEN** 健康检查通过且部署成功
- **THEN** 执行 `docker image prune -f` 并输出清理结果

### Requirement: main 分支保护（前端部署门控）

仓库 SHALL 提供 `scripts/setup-branch-protection.sh` 用于为 `main` 配置分支保护：禁止直接推送到 `main`、要求所有变更通过 Pull Request 合并、要求状态检查 `Lint & Format (repo-wide)` 与 `Web (typecheck / stylelint / build)` 与 `Server (typecheck / build / smoke)` 全部通过、要求分支为最新、禁止强推与删除分支。配置生效后，提交进入 `main` 之前 CI 必须全绿，EdgeOne Makers 仅在 PR 合并推送至 `main` 后才触发前端部署。

#### Scenario: CI 未通过无法合并

- **WHEN** Pull Request 的 CI 状态检查尚未完成或任一检查失败
- **THEN** GitHub 禁止该 PR 合并到 `main`，`main` 不会收到新提交，EdgeOne Makers 不触发部署

#### Scenario: CI 全绿后合并触发部署

- **WHEN** Pull Request 的三个必需状态检查全部通过且 PR 被合并到 `main`
- **THEN** 合并提交推送到 `main`，EdgeOne Makers 触发前端构建部署；后端部署 job 在 CI 于该合并提交成功后按路径门控决定是否执行

#### Scenario: 直接推送 main 被拒绝

- **WHEN** 本地直接向 `main` 执行 `git push`
- **THEN** GitHub 拒绝推送并提示需要通过 Pull Request 合并

#### Scenario: 分支保护脚本可重复执行

- **WHEN** 重复执行 `scripts/setup-branch-protection.sh`
- **THEN** 脚本以幂等方式更新 `main` 分支保护配置并成功退出

### Requirement: 分支保护配置脚本

`scripts/setup-branch-protection.sh` SHALL 通过 `gh api --method PUT repos/<owner>/<repo>/branches/main/protection` 提交分支保护配置，必需状态检查名称 MUST 与 `.github/workflows/ci.yml` 中三个 job 的 `name` 字段一致：`Lint & Format (repo-wide)`、`Web (typecheck / stylelint / build)`、`Server (typecheck / build / smoke)`；脚本 MUST 在未登录 `gh` 时给出明确错误提示并以非 0 退出。

#### Scenario: 未登录 gh 时给出提示

- **WHEN** 本机 `gh` 未登录且执行 `scripts/setup-branch-protection.sh`
- **THEN** 脚本输出未登录提示并以非 0 退出，不发送任何 API 请求

#### Scenario: 配置成功后输出结果

- **WHEN** 本机 `gh` 已登录且有仓库管理员权限
- **THEN** 脚本成功更新 `main` 分支保护并输出配置成功信息
