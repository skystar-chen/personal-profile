# common-ci-pipeline Specification

## Purpose

定义 CI 流水线的执行契约：哪些检查在什么条件下运行、server 编译产物必须通过启动级冒烟断言，使流水线结构与 monorepo 校验面一致且避免无关触发。

## Requirements

### Requirement: 流水线并行 job 结构

CI SHALL 由三个并行 job 组成：`lint`（仓库级 ESLint、format:check、check-node）、`web`（web typecheck、stylelint、web 构建）、`server`（server typecheck、单元测试、构建、冒烟测试）；三个 job MUST 互不依赖、并行调度。

#### Scenario: 全量变更触发

- **WHEN** 包含根级配置文件与前后端代码的提交进入流水线
- **THEN** lint、web、server 三个 job 全部执行且互为并行

#### Scenario: server job 执行单元测试

- **WHEN** 提交命中 server 范围并触发 server job
- **THEN** server job 在 typecheck 之后执行单元测试，测试通过后继续构建与冒烟测试

### Requirement: 按变更路径条件执行

`web` job SHALL 仅在变更命中 web 范围（apps/web/**、packages/shared/**、pnpm-lock.yaml、package.json、pnpm-workspace.yaml、.nvmrc、.npmrc、.prettierrc.json）时执行；`server` job SHALL 仅在变更命中 server 范围（apps/server/**、packages/shared/** 及上述同一组根级配置文件）时执行；`lint` job MUST 无条件执行。

#### Scenario: 仅前端代码变更

- **WHEN** 提交仅包含 apps/web 下的文件变更
- **THEN** lint 与 web job 执行，server job 被跳过

#### Scenario: 仅 server 代码变更

- **WHEN** 提交仅包含 apps/server 下的文件变更
- **THEN** lint 与 server job 执行，web job 被跳过

#### Scenario: lockfile 变更触发双端

- **WHEN** 提交包含 pnpm-lock.yaml 变更
- **THEN** web 与 server job 均执行

### Requirement: server 冒烟测试

`server` job 在构建成功后 SHALL 启动编译产物进程，并依次断言 `GET /api/health` 与 `GET /api/profile` 返回 HTTP 200；任一断言失败 MUST 使 server job 失败。

#### Scenario: 服务可正常启动并响应

- **WHEN** server job 构建完成并执行冒烟步骤
- **THEN** 服务进程启动后两个端点均返回 200，冒烟步骤通过

#### Scenario: 服务启动失败或端点异常

- **WHEN** 编译产物启动失败或任一端点未返回 200
- **THEN** 冒烟步骤以非零退出码失败，server job 标记失败

### Requirement: server 单元测试

`server` job SHALL 在 typecheck 之后、构建之前执行 `pnpm --filter @personal-profile/server test` 运行 Vitest 单元测试；测试 MUST 覆盖 RRF 融合排序、文本切块边界、scrypt 密码哈希校验、游客门禁固定拒绝文案与 Wiki 脏数据跳过判定；任一测试失败 MUST 使 server job 失败并阻止自动部署。

#### Scenario: 单元测试全部通过

- **WHEN** server job 执行 `pnpm --filter @personal-profile/server test`
- **THEN** 全部测试用例通过并以退出码 0 结束，job 继续执行构建与冒烟步骤

#### Scenario: 单元测试存在失败

- **WHEN** RRF 融合或游客门禁测试用例断言失败
- **THEN** 测试命令以非 0 退出码结束，server job 标记失败
- **AND** 依赖该 CI 结果的部署工作流不执行
