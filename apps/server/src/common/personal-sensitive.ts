import type { Visibility } from '@personal-profile/shared';

/** 个人敏感信息识别规则：上传可见性检测与游客敏感门禁共用同一份规则表 */
export const EMAIL_PATTERN = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
export const MOBILE_PATTERN = /(?<!\d)1[3-9]\d{9}(?!\d)/;
export const LANDLINE_PATTERN = /(?<!\d)0\d{2,3}-?\d{7,8}(?!\d)/;
export const ID_CARD_PATTERN = /(?<![0-9A-Za-z])\d{17}[\dXx](?![0-9A-Za-z])/;
export const PASSPORT_PATTERN = /(?<![0-9A-Za-z])[EeGg]\d{8}(?![0-9A-Za-z])/;
export const BANK_CARD_PATTERN = /(?<!\d)(?:62\d{14,17}|4\d{15}|5[1-5]\d{14})(?!\d)/;
export const WECHAT_ID_PATTERN =
  /(?:(?:微信号|微信账号|微信\s*id|wechat\s*id|vx号?)\s*[:：]?\s*|(?:微信|wechat|vx|v信)\s*[:：]\s*)[A-Za-z][-_A-Za-z0-9]{5,19}/i;
export const QQ_PATTERN = /(?:qq|扣扣)\s*[号:：]?\s*\d{5,11}/i;
export const CREDENTIAL_PATTERN =
  /(?:密码|口令|验证码|动态码|校验码|恢复码|助记词|私钥)\s*(?:[:：=]|是|为|\s)\s*[!-~]{4,}/;

/** 证件与身份材料关键词 */
export const IDENTITY_DOCUMENT_PATTERN =
  /(身份证|证件号|护照|户口本?|驾驶证|行驶证|社保卡|医保卡|出生证明)/i;
/** 学籍、学历与成绩材料关键词 */
export const EDUCATION_DOCUMENT_PATTERN =
  /(学籍在线验证|学籍验证|学历认证|学历证书电子注册|学信网|成绩单)/i;
/** 银行账户关键词 */
export const BANK_ACCOUNT_PATTERN = /(银行卡|信用卡|银行账号|银行帐号|支付宝账号|支付宝号)/i;
/** 公积金、纳税、收入与流水材料关键词 */
export const FINANCIAL_DOCUMENT_PATTERN =
  /(公积金|纳税申报|纳税记录|完税证明|收入证明|工资条|薪资证明|银行流水|存款证明)/i;
/** 体检与病历材料关键词 */
export const HEALTH_DOCUMENT_PATTERN = /(体检报告|体检结果|病历|诊断证明|既往病史)/i;
/** 密码本、恢复码、助记词等账号凭据材料关键词 */
export const SECRET_DOCUMENT_PATTERN =
  /(authenticator|密码本|恢复代码?|助记词|私钥|2fa|otp|两步验证)/i;
/** 房产与婚姻证件关键词 */
export const ASSET_DOCUMENT_PATTERN = /(结婚证|离婚证|房产证|不动产|购房合同)/i;

function unionPatterns(...patterns: RegExp[]): RegExp {
  return new RegExp(patterns.map((pattern) => `(?:${pattern.source})`).join('|'), 'i');
}

export type SensitiveCategory =
  | 'wechat'
  | 'credential'
  | 'identity'
  | 'education'
  | 'bank'
  | 'finance'
  | 'phone'
  | 'email'
  | 'contact'
  | 'qq'
  | 'health'
  | 'asset';

export interface SensitiveInfoRule {
  category: SensitiveCategory;
  /** 游客问句命中该类别敏感主题的模式 */
  asks: RegExp;
  /** 文本包含该类敏感值或敏感材料：用于上传可见性与入库敏感降级判定 */
  sensitivePattern: RegExp;
  /** 公开资料已写明该类敏感值：用于游客门禁判断是否已公开，没有实际值时不允许仅凭关键词放行 */
  publicPattern: RegExp;
}

const PHONE_OR_EMAIL_PATTERN = unionPatterns(MOBILE_PATTERN, LANDLINE_PATTERN, EMAIL_PATTERN);
const IDENTITY_VALUE_PATTERN = unionPatterns(ID_CARD_PATTERN, PASSPORT_PATTERN);

/** 敏感信息统一规则表：上传检测与游客回答门禁均以此为准 */
export const SENSITIVE_INFO_RULES: SensitiveInfoRule[] = [
  {
    category: 'wechat',
    asks: /(微信号|微信\s*号|微信账号|微信号码|微信(?:是多少|多少|id)|wechat|weixin|vx号|v信|加个?微信|微信给我)/i,
    sensitivePattern: WECHAT_ID_PATTERN,
    publicPattern: WECHAT_ID_PATTERN,
  },
  {
    category: 'credential',
    asks: /(支付密码|登录密码|取款密码|密码|口令|验证码|动态码|校验码|恢复码|助记词|私钥|密码本|两步验证|authenticator|2fa|otp)/i,
    sensitivePattern: unionPatterns(CREDENTIAL_PATTERN, SECRET_DOCUMENT_PATTERN),
    publicPattern: CREDENTIAL_PATTERN,
  },
  {
    category: 'identity',
    asks: /(身份证|证件号|证件号码|护照号|护照号码|护照是多少|户口本?|驾驶证号?|行驶证号?|社保卡号?|医保卡号?|港澳通行证|台胞证|出生证明)/,
    sensitivePattern: unionPatterns(ID_CARD_PATTERN, PASSPORT_PATTERN, IDENTITY_DOCUMENT_PATTERN),
    publicPattern: IDENTITY_VALUE_PATTERN,
  },
  {
    category: 'education',
    asks: /(学籍|学信网|学历认证|学历证书|成绩单)/,
    sensitivePattern: EDUCATION_DOCUMENT_PATTERN,
    publicPattern: EDUCATION_DOCUMENT_PATTERN,
  },
  {
    category: 'bank',
    asks: /(银行卡|银行卡号|卡号|银行账号|银行帐号|储蓄卡|信用卡|收款码|付款码|支付宝账号|支付宝号)/,
    sensitivePattern: unionPatterns(BANK_CARD_PATTERN, BANK_ACCOUNT_PATTERN),
    publicPattern: BANK_CARD_PATTERN,
  },
  {
    category: 'finance',
    asks: /(公积金|纳税申报|纳税记录|完税证明|收入证明|工资条|薪资证明|银行流水|存款证明|收入多少|工资多少)/,
    sensitivePattern: FINANCIAL_DOCUMENT_PATTERN,
    publicPattern: FINANCIAL_DOCUMENT_PATTERN,
  },
  {
    category: 'phone',
    asks: /(手机号|手机号码|电话号码|联系电话|私人电话|电话是多少|手机是多少)/,
    sensitivePattern: unionPatterns(MOBILE_PATTERN, LANDLINE_PATTERN),
    publicPattern: unionPatterns(MOBILE_PATTERN, LANDLINE_PATTERN),
  },
  {
    category: 'email',
    asks: /(邮箱|电子邮箱|邮件地址|e-?mail|email)/i,
    sensitivePattern: EMAIL_PATTERN,
    publicPattern: EMAIL_PATTERN,
  },
  {
    category: 'contact',
    asks: /(联系方式|怎么联系|如何联系)/,
    sensitivePattern: PHONE_OR_EMAIL_PATTERN,
    publicPattern: PHONE_OR_EMAIL_PATTERN,
  },
  {
    category: 'qq',
    asks: /(qq\s*号(?:码)?|qq\s*是多少|企鹅号)/i,
    sensitivePattern: QQ_PATTERN,
    publicPattern: QQ_PATTERN,
  },
  {
    category: 'health',
    asks: /(体检报告|体检结果|体检怎么样|病历|诊断证明|既往病史|病情|健康状况|健康报告)/,
    sensitivePattern: HEALTH_DOCUMENT_PATTERN,
    publicPattern: HEALTH_DOCUMENT_PATTERN,
  },
  {
    category: 'asset',
    asks: /(结婚证|离婚证|房产证|不动产|购房合同|名下房产)/,
    sensitivePattern: ASSET_DOCUMENT_PATTERN,
    publicPattern: ASSET_DOCUMENT_PATTERN,
  },
];

/** 上传说明中明确要求不公开的表述 */
const PRIVATE_VISIBILITY_PATTERN =
  /(不公开|别公开|不要公开|不能公开|不可公开|勿公开|不想公开|仅自己可见|仅我可见|只给自己看|只给我自己看|自己看就行|私密|保密|不要外传|别外传|不外传|不对外|不要让别人看|别让别人看|不要给别人看|别给别人看|不要分享|别分享|内部资料)/;

/** 文本中是否直接出现个人敏感信息值或敏感材料关键词（与游客敏感门禁共用规则表） */
export function containsSensitivePersonalData(text: string): boolean {
  if (!text) {
    return false;
  }
  return SENSITIVE_INFO_RULES.some((rule) => rule.sensitivePattern.test(text));
}

/** 上传说明或文件名是否明确要求不公开 */
export function requestsPrivateVisibility(text: string): boolean {
  return Boolean(text) && PRIVATE_VISIBILITY_PATTERN.test(text);
}

export interface ContentVisibilityInput {
  /** 消息文字或上传说明 */
  text?: string;
  /** 附件原始文件名 */
  fileName?: string;
  /** 文件抽取正文 */
  extractedText?: string;
}

/**
 * 判断本人录入内容默认可见性：
 * 明确说明不公开，或命中个人敏感信息/敏感材料时标记 owner；否则默认 public。
 */
export function resolveContentVisibility(input: ContentVisibilityInput): Visibility {
  const text = input.text ?? '';
  const fileName = input.fileName ?? '';
  const extractedText = input.extractedText ?? '';
  if (requestsPrivateVisibility(`${fileName}\n${text}`)) {
    return 'owner';
  }
  if (containsSensitivePersonalData([fileName, text, extractedText].filter(Boolean).join('\n'))) {
    return 'owner';
  }
  return 'public';
}
