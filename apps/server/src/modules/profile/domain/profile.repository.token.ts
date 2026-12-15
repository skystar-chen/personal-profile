/**
 * DI 注入令牌：面向接口（ProfileRepository）注入，
 * 避免具体实现类型泄漏到 application / interfaces 层。
 */
export const PROFILE_REPOSITORY = Symbol('PROFILE_REPOSITORY');
