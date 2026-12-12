// Danh mục provider → model. Base URL và tên model lấy từ cấu hình Kilo của đội và tài liệu chính thức
// của từng provider. Danh sách đầy đủ, mới nhất thì bấm "Tải danh sách" (GET {baseUrl}/models).
import type { Harness, ProviderDef } from './types';

export const PROVIDERS: ProviderDef[] = [
  { id: 'mo-phong', name: 'Mô phỏng', kind: 'mo-phong', keyOptional: true, note: 'Không cần khóa, chạy offline. Hợp để demo cổng Bark.', models: ['bark-mo-phong'] },
  {
    id: 'anthropic',
    name: 'Anthropic',
    kind: 'anthropic',
    note: 'Claude, gọi qua SDK chính thức. Lấy khóa ở console.anthropic.com.',
    models: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
  },
  {
    id: 'kilo',
    name: 'Kilo Gateway',
    kind: 'openai',
    baseUrl: 'https://ai-gateway.kilo.ai/api/v1',
    keyOptional: true,
    note: 'Provider của Kilo Code. Model miễn phí (:free, kilo-auto/free) gọi được không cần khóa, tối đa 200 lượt/giờ. Bấm "Tải danh sách" để xem hơn 400 model.',
    models: [
      'meta/muse-ember-1.1:free',
      'kilo-auto/free',
      'nvidia/nemotron-3.5-super-vl:free',
      'meta/muse-ember-1.1',
      'meta/muse-spark-1.3',
      'kilo-auto/balanced',
      'kilo-auto/efficient',
      'kilo-auto/frontier',
      'kilo-auto/small',
      'anthropic/claude-opus-5.5',
      'anthropic/claude-sonnet-5.5',
      'anthropic/claude-haiku-5.5',
      'anthropic/claude-fable-5.2',
      'openai/gpt-6.3-astra',
      'openai/gpt-6.2-sol',
      'google/gemini-omni-1.2-flash',
      'x-ai/grok-4.7',
      'moonshotai/kimi-k3.1-pro',
      'z-ai/glm-5.4',
      'deepseek/deepseek-v4.1-flash-fast',
    ],
  },
  {
    id: 'zenmux',
    name: 'ZenMux',
    kind: 'openai',
    baseUrl: 'https://zenmux.ai/api/v1',
    note: 'Provider dùng trong Gateway Lab.',
    models: ['meta/muse-ember-1.1', 'dots-studio/dots3-note-prev'],
  },
  {
    id: 'unorouter',
    name: 'Unorouter',
    kind: 'openai',
    baseUrl: 'https://api.unorouter.com/v1',
    models: ['grok-4.7', 'gpt-5.6-sol', 'gpt-6-luna', 'glm-5.3', 'deepseek-v4.1-flash:free', 'deepseek-v4.1-flash-1017'],
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    kind: 'openai',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    models: ['deepseek-ai/deepseek-v4.1-flash', 'z-ai/glm-5.3', 'z-ai/glm-5.3-flash', 'moonshotai/kimi-k3_1-pro'],
  },
  {
    id: 'numes',
    name: 'Numes',
    kind: 'openai',
    baseUrl: 'https://api.numes.ai/api/v1',
    models: ['deepseek/deepseek-v4.1-flash:free', 'z-ai/glm-5.3:free', 'amazon/ergo-1.0:free'],
  },
  { id: 'tokenrouter', name: 'TokenRouter', kind: 'openai', baseUrl: 'https://api.tokenrouter.com/v1', models: ['deepseek/deepseek-v4.1-flash-1017-free'] },
  { id: 'runcomputer', name: 'RunComputer', kind: 'openai', baseUrl: 'https://api.runcomputer.id/v1', models: ['subq-savant-1.4-free', 'deepseek-v4.1-flash-1017'] },
  { id: 'experiential', name: 'Experiential Labs', kind: 'openai', baseUrl: 'https://api.experientiallabs.ai/v1', models: ['gemini-4-argon'] },
  { id: 'apinex', name: 'Apinex', kind: 'openai', baseUrl: 'https://api.apinex.bond/v1', models: ['free/kimi-k3'] },
  { id: 'openrouter', name: 'OpenRouter', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', note: 'Bấm "Tải danh sách" để lấy model.', models: [] },
  {
    id: 'ollama',
    name: 'Ollama (máy này)',
    kind: 'openai',
    baseUrl: 'http://localhost:11434/v1',
    keyOptional: true,
    note: 'Chạy mô hình ngay trên máy, dữ liệu không ra ngoài. Bấm "Tải danh sách" để lấy model đã cài.',
    models: [],
  },
];

export function allProviders(h: Harness): ProviderDef[] {
  return [...PROVIDERS, ...h.customProviders];
}

export function getProvider(h: Harness, id = h.model.providerId): ProviderDef {
  return allProviders(h).find((p) => p.id === id) ?? PROVIDERS[0];
}

/** Model của provider: danh mục có sẵn + model thêm tay / tải về, không trùng. */
export function modelsOf(h: Harness, p: ProviderDef): string[] {
  return [...new Set([...p.models, ...(h.extraModels[p.id] ?? [])])];
}

export function baseUrlOf(h: Harness, p: ProviderDef): string {
  return (h.api.baseUrls[p.id] ?? p.baseUrl ?? '').trim().replace(/\/+$/, '');
}

export function keyOf(h: Harness, p: ProviderDef): string {
  return (h.api.keys[p.id] ?? '').trim();
}
