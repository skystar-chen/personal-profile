import crypto from 'crypto';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

/**
 * 密码哈希：scrypt + 16 字节随机盐，存储格式 scrypt$N$r$p$salt$hash（base64url）。
 * 不依赖任何框架，供种子脚本与认证模块复用。
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(SALT_LENGTH);
  const derived = crypto.scryptSync(password, salt, KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return [
    'scrypt',
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
    salt.toString('base64url'),
    derived.toString('base64url'),
  ].join('$');
}

/** 登录密码客户端预哈希盐：前后端必须保持一致（明文密码不直接出现在请求体中） */
export const LOGIN_PREHASH_SALT = 'personal-profile-login-v1';

/**
 * 登录请求密码预哈希：scrypt(rawPassword, 固定盐, N=16384, r=8, p=1, dkLen=64) → base64url。
 * 客户端使用 @noble/hashes 计算同一结果后再发给服务端；服务端在种子初始化时对
 * 环境变量里的原始密码执行同样预哈希，再写入带随机盐的密码哈希。
 */
export function prehashLoginPassword(rawPassword: string): string {
  const derived = crypto.scryptSync(
    rawPassword,
    Buffer.from(LOGIN_PREHASH_SALT, 'utf8'),
    KEY_LENGTH,
    {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
    }
  );
  return derived.toString('base64url');
}

/** 校验密码；任何格式异常都返回 false，不抛出 */
export function verifyPassword(password: string, stored: string): boolean {
  try {
    const parts = stored.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') {
      return false;
    }
    const n = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p)) {
      return false;
    }
    const salt = Buffer.from(parts[4]!, 'base64url');
    const expected = Buffer.from(parts[5]!, 'base64url');
    if (salt.length === 0 || expected.length !== KEY_LENGTH) {
      return false;
    }
    const derived = crypto.scryptSync(password, salt, KEY_LENGTH, { N: n, r, p });
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/** 生成会话令牌：32 字节随机值（base64url） */
export function createSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/** 会话令牌哈希：数据库只保存哈希值 */
export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
