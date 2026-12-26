import {
  hashPassword,
  prehashLoginPassword,
  verifyPassword,
} from '../../common/security/password-hasher';
import { loadAiConfig, type AiConfig } from '../../config/ai-config';

import { openAiDatabase, recoverInterruptedState } from './ai-connection';

import type Database from 'better-sqlite3';

export const OWNER_ACCOUNT_ID = 'owner';
export const OWNER_USERNAME = 'sky-star';

/**
 * 初始化唯一本人账号（幂等）：
 * - 不存在且环境变量提供用户名与密码时创建；
 * - 已存在但环境变量密码与库中哈希不匹配时，按新密码更新（便于修改初始密码或在旧格式数据上完成迁移）；
 * - 密码只保存「客户端预哈希值」的 scrypt 加盐哈希，明文与预哈希原文都不入库。
 */
export function ensureOwnerAccount(db: Database.Database, config: AiConfig): void {
  if (!config.ownerUsername || !config.ownerPassword) {
    console.warn('[ai-seed] 未设置 OWNER_USERNAME 或 OWNER_PASSWORD，跳过本人账号初始化');
    return;
  }

  const passwordHash = hashPassword(prehashLoginPassword(config.ownerPassword));
  const now = Date.now();
  const existing = db
    .prepare('SELECT id, password_hash FROM owner_account WHERE username = ?')
    .get(config.ownerUsername) as { id: string; password_hash: string } | undefined;
  if (existing) {
    if (!verifyPassword(prehashLoginPassword(config.ownerPassword), existing.password_hash)) {
      db.prepare(
        `UPDATE owner_account
         SET password_hash = ?, updated_by_id = ?, updated_by_name = ?, updated_at = ?
         WHERE id = ?`
      ).run(passwordHash, 'system', '系统', now, existing.id);
      console.warn(`[ai-seed] 已按环境变量更新本人账号 ${config.ownerUsername} 的密码`);
    }
    return;
  }

  db.prepare(
    `INSERT INTO owner_account (
       id, username, password_hash, display_name, status,
       created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
     ) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)`
  ).run(
    OWNER_ACCOUNT_ID,
    config.ownerUsername,
    passwordHash,
    config.ownerDisplayName,
    'system',
    '系统',
    now,
    'system',
    '系统',
    now
  );
  console.warn(`[ai-seed] 已初始化本人账号 ${config.ownerUsername}`);
}

/** 启动初始化：建表 + 本人账号种子 + 遗留状态恢复（在 main.ts 监听前调用） */
export function initializeAiDatabase(config: AiConfig = loadAiConfig()): void {
  const db = openAiDatabase(config.aiDbPath);
  try {
    ensureOwnerAccount(db, config);
    recoverInterruptedState(db);
  } finally {
    db.close();
  }
}
