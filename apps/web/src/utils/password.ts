import { scryptAsync } from '@noble/hashes/scrypt.js';

/** 与服务端 LOGIN_PREHASH_SALT 保持一致 */
const LOGIN_PREHASH_SALT = new TextEncoder().encode('personal-profile-login-v1');

/** 与服务端 prehashLoginPassword 保持一致的 scrypt 参数 */
const SCRYPT_PARAMS = {
  N: 16384,
  r: 8,
  p: 1,
  dkLen: 64,
} as const;

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * 登录密码客户端预哈希：先用 scrypt 派生摘要再随请求发送，
 * 请求体与网络日志中不出现明文密码；服务端用同一算法对初始密码预哈希后校验。
 */
export async function prehashLoginPassword(rawPassword: string): Promise<string> {
  const derived = await scryptAsync(rawPassword, LOGIN_PREHASH_SALT, SCRYPT_PARAMS);
  return toBase64Url(derived);
}

export default prehashLoginPassword;
