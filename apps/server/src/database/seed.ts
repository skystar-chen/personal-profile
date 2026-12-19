import fs from 'fs';
import path from 'path';

import Database from 'better-sqlite3';

import { RESUME_PROFILE } from './resume-data';

import type { ResumeProfile } from '@personal-profile/shared';

/**
 * SQLite 种子脚本：建 profile 表并在表空时写入简历数据。
 * 由 dev:server / start 脚本在应用启动前执行，保证 GET /api/profile 始终有数据可返回。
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
 * 初始化数据库：建表 + 空表种子化。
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

  const countRow = db.prepare('SELECT COUNT(*) AS count FROM profile').get() as { count: number };

  if (countRow.count === 0) {
    db.prepare('INSERT INTO profile (id, payload) VALUES (?, ?)').run(
      PROFILE_ID,
      JSON.stringify(data)
    );
    console.log(`[seed] profile 表为空，已写入简历种子数据（id=${PROFILE_ID}）`);
  } else {
    console.log(`[seed] profile 表已有 ${countRow.count} 条记录，跳过种子化`);
  }

  db.close();
}

// 直接执行时运行种子化
if (require.main === module) {
  seedDatabase();
}
