import { Injectable } from '@nestjs/common';

import { AiDbService } from '../../../database/ai/ai-db.service';

import type {
  AuthSessionRecord,
  AuthSessionRepository,
  OwnerAccountRecord,
  OwnerAccountRepository,
  SessionWithAccount,
} from '../domain/auth.models';

interface OwnerAccountRow {
  id: string;
  username: string;
  password_hash: string;
  display_name: string;
  status: string;
  last_login_at: number | null;
  created_at: number;
}

interface AuthSessionRow {
  id: string;
  account_id: string;
  token_hash: string;
  expires_at: number;
  revoked_at: number | null;
  created_at: number;
}

function mapAccount(row: OwnerAccountRow): OwnerAccountRecord {
  return {
    id: row.id,
    username: row.username,
    passwordHash: row.password_hash,
    displayName: row.display_name,
    status: row.status,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
  };
}

function mapSession(row: AuthSessionRow): AuthSessionRecord {
  return {
    id: row.id,
    accountId: row.account_id,
    tokenHash: row.token_hash,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
  };
}

/** SQLite 认证仓储：同时实现账号仓储与会话仓储端口 */
@Injectable()
export class SqliteAuthRepository implements OwnerAccountRepository, AuthSessionRepository {
  constructor(private readonly aiDb: AiDbService) {}

  async findByUsername(username: string): Promise<OwnerAccountRecord | null> {
    const row = this.aiDb.db
      .prepare('SELECT * FROM owner_account WHERE username = ?')
      .get(username) as OwnerAccountRow | undefined;
    return row ? mapAccount(row) : null;
  }

  async findById(id: string): Promise<OwnerAccountRecord | null> {
    const row = this.aiDb.db.prepare('SELECT * FROM owner_account WHERE id = ?').get(id) as
      OwnerAccountRow | undefined;
    return row ? mapAccount(row) : null;
  }

  async insertAccount(
    record: OwnerAccountRecord,
    actorId: string,
    actorName: string
  ): Promise<void> {
    this.aiDb.db
      .prepare(
        `INSERT INTO owner_account (
          id, username, password_hash, display_name, status, last_login_at,
          created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        record.id,
        record.username,
        record.passwordHash,
        record.displayName,
        record.status,
        record.lastLoginAt,
        actorId,
        actorName,
        record.createdAt,
        actorId,
        actorName,
        record.createdAt
      );
  }

  async updatePasswordHash(
    id: string,
    passwordHash: string,
    actorId: string,
    actorName: string
  ): Promise<void> {
    this.aiDb.db
      .prepare(
        `UPDATE owner_account
         SET password_hash = ?, updated_by_id = ?, updated_by_name = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(passwordHash, actorId, actorName, Date.now(), id);
  }

  async updateLastLogin(id: string, at: number): Promise<void> {
    this.aiDb.db
      .prepare(
        `UPDATE owner_account SET last_login_at = ?, updated_by_id = ?, updated_by_name = ?, updated_at = ? WHERE id = ?`
      )
      .run(at, 'system', '系统', at, id);
  }

  async createSession(
    input: Omit<AuthSessionRecord, 'createdAt' | 'revokedAt'> & { ip: string; userAgent: string },
    actorId: string,
    actorName: string
  ): Promise<void> {
    const now = Date.now();
    this.aiDb.db
      .prepare(
        `INSERT INTO auth_session (
          id, account_id, token_hash, expires_at, revoked_at, ip, user_agent,
          created_by_id, created_by_name, created_at, updated_by_id, updated_by_name, updated_at
        ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.id,
        input.accountId,
        input.tokenHash,
        input.expiresAt,
        input.ip,
        input.userAgent,
        actorId,
        actorName,
        now,
        actorId,
        actorName,
        now
      );
  }

  async findValidSessionWithAccount(
    tokenHash: string,
    now: number
  ): Promise<SessionWithAccount | null> {
    const row = this.aiDb.db
      .prepare(
        `SELECT s.id AS s_id, s.account_id, s.token_hash, s.expires_at, s.revoked_at, s.created_at AS s_created_at,
                a.id AS a_id, a.username, a.password_hash, a.display_name, a.status, a.last_login_at, a.created_at AS a_created_at
         FROM auth_session s
         JOIN owner_account a ON a.id = s.account_id
         WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ? AND a.status = 'active'
         LIMIT 1`
      )
      .get(tokenHash, now) as
      | (AuthSessionRow & {
          s_id: string;
          s_created_at: number;
          a_id: string;
          username: string;
          password_hash: string;
          display_name: string;
          status: string;
          last_login_at: number | null;
          a_created_at: number;
        })
      | undefined;
    if (!row) {
      return null;
    }
    return {
      session: mapSession({
        id: row.s_id,
        account_id: row.account_id,
        token_hash: row.token_hash,
        expires_at: row.expires_at,
        revoked_at: row.revoked_at,
        created_at: row.s_created_at,
      }),
      account: mapAccount({
        id: row.a_id,
        username: row.username,
        password_hash: row.password_hash,
        display_name: row.display_name,
        status: row.status,
        last_login_at: row.last_login_at,
        created_at: row.a_created_at,
      }),
    };
  }

  async revokeSession(id: string, at: number, actorId: string, actorName: string): Promise<void> {
    this.aiDb.db
      .prepare(
        `UPDATE auth_session SET revoked_at = ?, updated_by_id = ?, updated_by_name = ?, updated_at = ? WHERE id = ? AND revoked_at IS NULL`
      )
      .run(at, actorId, actorName, at, id);
  }
}
