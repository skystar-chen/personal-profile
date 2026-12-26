export interface OwnerAccountRecord {
  id: string;
  username: string;
  passwordHash: string;
  displayName: string;
  status: string;
  lastLoginAt: number | null;
  createdAt: number;
}

export interface AuthSessionRecord {
  id: string;
  accountId: string;
  tokenHash: string;
  expiresAt: number;
  revokedAt: number | null;
  createdAt: number;
}

export interface SessionWithAccount {
  session: AuthSessionRecord;
  account: OwnerAccountRecord;
}

export interface OwnerAccountRepository {
  findByUsername(username: string): Promise<OwnerAccountRecord | null>;
  findById(id: string): Promise<OwnerAccountRecord | null>;
  insertAccount(record: OwnerAccountRecord, actorId: string, actorName: string): Promise<void>;
  updatePasswordHash(
    id: string,
    passwordHash: string,
    actorId: string,
    actorName: string
  ): Promise<void>;
  updateLastLogin(id: string, at: number): Promise<void>;
}

export interface AuthSessionRepository {
  createSession(
    input: Omit<AuthSessionRecord, 'createdAt' | 'revokedAt'> & { ip: string; userAgent: string },
    actorId: string,
    actorName: string
  ): Promise<void>;
  findValidSessionWithAccount(tokenHash: string, now: number): Promise<SessionWithAccount | null>;
  revokeSession(id: string, at: number, actorId: string, actorName: string): Promise<void>;
}

export interface PasswordHasher {
  hash(password: string): string;
  verify(password: string, storedHash: string): boolean;
}

export const OWNER_ACCOUNT_REPOSITORY = Symbol('OWNER_ACCOUNT_REPOSITORY');
export const AUTH_SESSION_REPOSITORY = Symbol('AUTH_SESSION_REPOSITORY');
export const PASSWORD_HASHER = Symbol('PASSWORD_HASHER');
