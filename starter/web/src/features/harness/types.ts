// Cấu hình harness: thứ quyết định trợ lý "là ai" (soul.md), "biết làm gì" (skill), "chạm được vào đâu" (MCP)
// và "chạy bằng mô hình nào" (model + API). Lưu trong trình duyệt.

export type Skill = {
  id: string;
  name: string;
  description: string;
  /** Nội dung SKILL.md (không tin cậy: có thể tải từ chợ skill). */
  body: string;
  enabled: boolean;
};

export type McpServer = {
  id: string;
  name: string;
  transport: 'stdio' | 'http';
  command?: string;
  args?: string[];
  url?: string;
  /** Biến môi trường thật. Không bao giờ vào prompt; mô hình chỉ thấy chìa giả. */
  env: Record<string, string>;
  enabled: boolean;
};

/** 'agent' = harness thật chạy trên máy (kilo serve / opencode serve), gọi qua HTTP API kiểu OpenCode. */
export type ProviderKind = 'mo-phong' | 'anthropic' | 'openai' | 'agent';
export type Effort = 'low' | 'medium' | 'high';

/** Một nhà cung cấp mô hình. kind 'openai' = API kiểu OpenAI (POST {baseUrl}/chat/completions). */
export type ProviderDef = {
  id: string;
  name: string;
  kind: ProviderKind;
  baseUrl?: string;
  /** Gọi được không cần khóa (model miễn phí, Ollama trên máy). */
  keyOptional?: boolean;
  note?: string;
  models: string[];
  /** Provider do người dùng tự thêm. */
  custom?: boolean;
};

/** Bộ công cụ agent (Kilo Code, Cline, OpenCode…): quyết định nhóm provider được chọn. */
export type HarnessDef = {
  id: string;
  name: string;
  note: string;
  providers: string[];
};

export type ModelCfg = {
  harnessId: string;
  providerId: string;
  model: string;
  effort: Effort;
  maxTokens: number;
};

export type ApiCfg = {
  /** Khóa theo id provider. Chỉ lưu trên trình duyệt này. */
  keys: Record<string, string>;
  /** Base URL người dùng sửa, theo id provider. */
  baseUrls: Record<string, string>;
  timeoutSec: number;
};

export type Harness = {
  soul: string;
  skills: Skill[];
  mcp: McpServer[];
  model: ModelCfg;
  api: ApiCfg;
  customProviders: ProviderDef[];
  /** Model thêm tay hoặc tải từ /models, theo id provider. */
  extraModels: Record<string, string[]>;
};
