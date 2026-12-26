# common-server-profile Specification

## Purpose

Profile 领域服务（common-server-profile）：提供 `GET /api/profile` 个人简历聚合接口，数据存储于 SQLite（better-sqlite3），启动时自动种子化简历数据，领域类型与 `packages/shared` 共享，遵循 DDD 四层（domain / application / infrastructure / interfaces）。

## Requirements

### Requirement: GET /api/profile 接口契约

server SHALL 提供 `GET /api/profile` 接口：成功返回 200 与简历聚合 JSON（含 basicInfo、jobIntention、skills、workExperience、projects、education、selfEvaluation 七个字段，类型定义于 `packages/shared`）；简历数据 SHALL 以陈星星简历 PDF 内容为唯一数据源；请求的简历记录不存在时返回 404。

#### Scenario: 成功返回简历聚合

- **WHEN** 客户端请求 `GET /api/profile` 且 SQLite 中存在简历记录
- **THEN** 返回 200 状态码与完整简历聚合 JSON，结构与 `@personal-profile/shared` 的 `ResumeProfile` 类型一致

#### Scenario: 数据不存在

- **WHEN** SQLite 中不存在简历记录
- **THEN** 返回 404 状态码与错误信息

### Requirement: SQLite 仓储实现

Profile 仓储 SHALL 以 SQLite（better-sqlite3）实现，替换现有内存实现：数据库文件存放于 `apps/server/data/profile.db`；仓储 SHALL 将简历聚合以单行 JSON 文本持久化于 `profile` 表；domain 层 SHALL 保持零框架依赖（不引入 better-sqlite3 类型到 domain 层）。

#### Scenario: 仓储读写

- **WHEN** 种子脚本向 `profile` 表写入简历数据后请求 `GET /api/profile`
- **THEN** 接口返回的数据与写入数据一致

#### Scenario: domain 层零框架依赖

- **WHEN** 检查 `modules/profile/domain` 目录的 import 语句
- **THEN** 仅存在对 `@personal-profile/shared` 的依赖，不存在对 better-sqlite3、@nestjs 的依赖

### Requirement: 启动自动种子化

server SHALL 提供种子脚本（`apps/server/src/database/seed.ts`）：建表；`profile` 表为空时写入陈星星简历种子数据；`profile` 表已有默认记录（`id='default'`）且与代码种子不一致时，SHALL 以代码种子覆盖更新该默认记录；内容一致时 MUST NOT 写入。`pnpm dev:server` 启动流程 SHALL 先执行种子脚本再启动 NestJS 应用，保证接口始终返回最新简历数据。

#### Scenario: 空库自动种子

- **WHEN** `apps/server/data/profile.db` 不存在或 `profile` 表为空时启动 server
- **THEN** 种子脚本自动建表并写入简历种子数据，`GET /api/profile` 返回 200 与最新简历数据

#### Scenario: 非空库不重复写入

- **WHEN** `profile` 表已有默认记录且与代码种子数据一致时再次执行种子脚本
- **THEN** 已有记录不被写入，`updated_at` 保持不变

#### Scenario: 非空库种子变更自动同步

- **WHEN** `profile` 表已有默认记录但与代码种子数据不一致时启动 server
- **THEN** 种子脚本以代码种子覆盖该默认记录，`GET /api/profile` 返回更新后的简历数据
- **AND** `profile` 表中其他 `id` 的记录保持不变
