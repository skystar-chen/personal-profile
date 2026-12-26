import fs from 'fs';
import path from 'path';

import Database from 'better-sqlite3';
import * as sqliteVec from 'sqlite-vec';

import { SYSTEM_ACTOR, nowMs } from '../../common/audit';

import { runAiDataMigrations } from './ai-migrations';
import { applyAiSchema } from './ai-schema';

/** 打开 AI 数据库：创建目录、设置 WAL/外键/忙等、加载 sqlite-vec 扩展、建表 */
export function openAiDatabase(dbPath: string): Database.Database {
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  sqliteVec.load(db);
  applyAiSchema(db);
  runAiDataMigrations(db);
  return db;
}

/**
 * 启动恢复：把上次进程退出时遗留的 streaming 消息标记为 failed，
 * 把 running 入库任务重置为 pending，把 running Wiki 编译标记为 failed，并激活其阻塞任务。
 */
export function recoverInterruptedState(db: Database.Database): void {
  const now = nowMs();
  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE chat_message
       SET status = 'failed', error_code = COALESCE(error_code, 'server_restarted'),
           updated_by_id = ?, updated_by_name = ?, updated_at = ?
       WHERE status = 'streaming'`
    ).run(SYSTEM_ACTOR.id, SYSTEM_ACTOR.name, now);

    db.prepare(
      `UPDATE ingest_job
       SET status = 'pending', updated_by_id = ?, updated_by_name = ?, updated_at = ?
       WHERE status = 'running'`
    ).run(SYSTEM_ACTOR.id, SYSTEM_ACTOR.name, now);

    db.prepare(
      `UPDATE ingest_job
       SET next_run_at = ?, updated_by_id = ?, updated_by_name = ?, updated_at = ?
       WHERE status = 'pending' AND next_run_at IS NULL AND target_type = 'memory'
         AND target_id IN (
           SELECT ms.id FROM memory_source ms
           JOIN chat_message cm ON cm.id = ms.message_id
           WHERE cm.status != 'streaming'
         )`
    ).run(now, SYSTEM_ACTOR.id, SYSTEM_ACTOR.name, now);

    db.prepare(
      `UPDATE wiki_compile_run
       SET status = 'failed', finished_at = ?, error_message = COALESCE(error_message, '服务重启中断'),
           updated_by_id = ?, updated_by_name = ?, updated_at = ?
       WHERE status = 'running'`
    ).run(now, SYSTEM_ACTOR.id, SYSTEM_ACTOR.name, now);
  });
  tx();
}
