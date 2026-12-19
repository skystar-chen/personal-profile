import fs from 'fs';
import path from 'path';

import { Injectable } from '@nestjs/common';
import Database from 'better-sqlite3';

import type { ProfileRepository } from '../domain/profile.repository';
import type { ResumeProfile } from '@personal-profile/shared';

/**
 * 仓储适配器（Adapter）：SQLite（better-sqlite3 同步驱动）实现 domain 层声明的 ProfileRepository 端口。
 *
 * 说明：建表与种子化由启动流程统一执行（main.ts 启动前调用 seed.ts，幂等），
 * 仓储只负责读写；构造时同步打开连接。
 */
@Injectable()
export class SqliteProfileRepository implements ProfileRepository {
  private readonly db: Database.Database;

  constructor() {
    this.db = new Database(resolveDbPath());
  }

  async findById(id: string): Promise<ResumeProfile | null> {
    const row = this.db.prepare('SELECT payload FROM profile WHERE id = ?').get(id) as
      { payload: string } | undefined;

    if (!row) {
      return null;
    }

    return JSON.parse(row.payload) as ResumeProfile;
  }

  async save(id: string, payload: ResumeProfile): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO profile (id, payload) VALUES (?, ?)
         ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = datetime('now', 'localtime')`
      )
      .run(id, JSON.stringify(payload));
  }

  async existsAny(): Promise<boolean> {
    const row = this.db.prepare('SELECT COUNT(*) AS count FROM profile').get() as { count: number };
    return row.count > 0;
  }
}

/** 数据库文件路径：apps/server/data/profile.db —— 按编译产物位置向上找包根（apps/server），与 seed.ts 规则一致 */
function resolveDbPath(): string {
  // 本文件编译后位于 dist 下（CJS 产物恒有 __filename），向上回溯到 package.json 所在的包根
  let dir = path.dirname(__filename);
  while (!fs.existsSync(path.join(dir, 'package.json'))) {
    const parent = path.dirname(dir);
    if (parent === dir) {
      throw new Error(
        `[sqlite-profile.repository] 未找到包根（从 ${__filename} 向上无 package.json）`
      );
    }
    dir = parent;
  }
  return path.join(dir, 'data/profile.db');
}
