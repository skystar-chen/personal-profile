import { SENSITIVE_INFO_RULES, type SensitiveCategory } from '../../../common/personal-sensitive';

/**
 * 游客敏感信息安全门禁：确定性规则先于 LLM 分类器执行。
 *
 * 判定原则：网站上已经写明（公开资料中存在对应信息）的内容属于公开内容，游客可以询问；
 * 只有问句索取个人隐私或账号安全信息、且公开资料中并未写明时才拦截。
 * 规则表与上传可见性判定共用 common/personal-sensitive.ts，保证两处对敏感信息的定义一致。
 * 仅游客模式生效；本人登录不受限制。
 */

export type { SensitiveCategory };

export interface GuestSensitivityResult {
  sensitive: boolean;
  categories: SensitiveCategory[];
}

/**
 * 评估游客问题是否触发敏感信息拦截：
 * 命中敏感主题且公开资料未写明对应信息时拦截；公开资料已写明的类别放行。
 * 未命中任何敏感主题时不读取公开资料。
 */
export function evaluateGuestSensitivity(
  message: string,
  getPublicText: () => string
): GuestSensitivityResult {
  const matched = SENSITIVE_INFO_RULES.filter((rule) => rule.asks.test(message));
  if (matched.length === 0) {
    return { sensitive: false, categories: [] };
  }
  const publicText = getPublicText();
  const blocked: SensitiveCategory[] = [];
  for (const rule of matched) {
    if (!rule.publicPattern.test(publicText)) {
      blocked.push(rule.category);
    }
  }
  return { sensitive: blocked.length > 0, categories: blocked };
}
