/** 本人账号公开视图 */
export interface OwnerAccountView {
  id: string;
  username: string;
  displayName: string;
}

/** 登录请求体；password 为客户端 scrypt 预哈希后的 base64url 摘要，不是明文密码 */
export interface LoginRequest {
  username: string;
  password: string;
}

/** 登录成功响应体 */
export interface LoginResponse {
  account: OwnerAccountView;
}

/** 当前登录态响应体 */
export interface AuthMeResponse {
  authenticated: boolean;
  account: OwnerAccountView | null;
}
