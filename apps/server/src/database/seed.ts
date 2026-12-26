import fs from 'fs';
import { isDeepStrictEqual } from 'node:util';
import path from 'path';

import Database from 'better-sqlite3';

import { RESUME_PROFILE } from './resume-data';

import type { ResumeProfile } from '@personal-profile/shared';

/**
 * SQLite 种子脚本：建 profile 表，并在默认记录缺失时写入、与代码种子不一致时覆盖同步。
 * 由 dev:server / start 脚本在应用启动前执行，保证 GET /api/profile 始终返回最新简历数据。
 */

/** 从编译产物目录向上查找包含 package.json 的包根，兼容 dist 与 dist/src 等不同输出层级 */
function findPackageRoot(startDir: string): string {
  let dir = startDir;
  while (!fs.existsSync(path.join(dir, 'package.json'))) {
    const parent = path.dirname(dir);
    if (parent === dir) {
      throw new Error(`[seed] 未找到包根（从 ${startDir} 向上无 package.json）`);
    }
    dir = parent;
  }
  return dir;
}

/** 数据库文件位置：apps/server/data/profile.db */
const DB_PATH = path.join(findPackageRoot(__dirname), 'data/profile.db');

export const PROFILE_ID = 'default';

/**
 * 初始化数据库：建表 + 同步默认简历记录。
 * 独立导出供启动流程与测试复用。
 */
export function seedDatabase(dbPath: string = DB_PATH, data: ResumeProfile = RESUME_PROFILE): void {
  // data 目录可能不存在（首次运行 / .gitignore 忽略），先确保目录存在
  const dataDir = path.dirname(dbPath);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const db = new Database(dbPath);

  db.exec(`
    CREATE TABLE IF NOT EXISTS profile (
      id TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    )
  `);

  const existing = db.prepare('SELECT payload FROM profile WHERE id = ?').get(PROFILE_ID) as
    { payload: string } | undefined;

  if (!existing) {
    db.prepare('INSERT INTO profile (id, payload) VALUES (?, ?)').run(
      PROFILE_ID,
      JSON.stringify(data)
    );
    console.log(`[seed] 默认简历记录不存在，已写入简历种子数据（id=${PROFILE_ID}）`);
  } else {
    let current: unknown;
    try {
      current = JSON.parse(existing.payload);
    } catch {
      current = undefined;
    }
    if (isDeepStrictEqual(current, data)) {
      console.log(`[seed] 默认简历记录与代码种子一致，跳过写入（id=${PROFILE_ID}）`);
    } else {
      db.prepare(
        "UPDATE profile SET payload = ?, updated_at = datetime('now', 'localtime') WHERE id = ?"
      ).run(JSON.stringify(data), PROFILE_ID);
      console.log(`[seed] 默认简历记录与代码种子不一致，已覆盖更新（id=${PROFILE_ID}）`);
    }
  }

  db.close();
}

// 直接执行时运行种子化
if (require.main === module) {
  seedDatabase();
}
