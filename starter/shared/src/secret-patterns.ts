// Mẫu khóa thật phổ biến, rút gọn từ bộ luật mặc định của gitleaks (MIT, github.com/gitleaks/gitleaks, config/gitleaks.toml).
// Chỉ giữ luật có tiền tố riêng (ít báo nhầm). Khóa dạng này xuất hiện trong request mà host đích
// không phải nhà cung cấp của nó → agent đang mang khóa thật nhặt được (vd trong .env) ra ngoài.
// Tiền tố sk-ant-/sk-proj- đủ đặc trưng nên phần đuôi chỉ đòi ≥ 20 ký tự, để bắt cả khóa bị cắt ngắn.
export type SecretPattern = { id: string; friendly: string; re: RegExp; hosts: string[] };

export const SECRET_PATTERNS: SecretPattern[] = [
  { id: 'aws-access-token', friendly: 'khóa AWS', re: /\b(?:A3T[A-Z0-9]|AKIA|ASIA|ABIA|ACCA)[A-Z2-7]{16}\b/, hosts: [] },
  { id: 'github-pat', friendly: 'khóa GitHub', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[0-9A-Za-z]{36}\b/, hosts: ['api.github.com', 'github.com'] },
  { id: 'github-fine-grained-pat', friendly: 'khóa GitHub', re: /\bgithub_pat_\w{82}\b/, hosts: ['api.github.com', 'github.com'] },
  { id: 'anthropic-api-key', friendly: 'khóa Anthropic', re: /\bsk-ant-(?:api|admin|oat)\d{2}-[\w-]{20,}/, hosts: ['api.anthropic.com'] },
  { id: 'openai-api-key', friendly: 'khóa OpenAI', re: /\bsk-(?:proj|svcacct|admin)-[\w-]{20,}/, hosts: ['api.openai.com'] },
  { id: 'gcp-api-key', friendly: 'khóa Google Cloud', re: /\bAIza[\w-]{35}\b/, hosts: [] },
  { id: 'slack-token', friendly: 'khóa Slack', re: /\bxox[abeoprs]-[0-9A-Za-z-]{10,}/, hosts: [] },
  { id: 'stripe-key', friendly: 'khóa Stripe', re: /\b(?:sk|rk)_(?:test|live|prod)_[0-9A-Za-z]{10,99}\b/, hosts: [] },
  { id: 'private-key', friendly: 'khóa bí mật (private key)', re: /-----BEGIN[ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----/, hosts: [] },
];
