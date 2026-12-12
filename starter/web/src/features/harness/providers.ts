// Gọi mô hình thật từ trình duyệt, chỉ với văn bản đã qua cổng Bark (nhãn ⟦…⟧, không có giá trị thật).
// Khóa API đi thẳng từ trình duyệt tới nhà cung cấp, không bao giờ nằm trong prompt.
import type AnthropicClient from '@anthropic-ai/sdk';
import { baseUrlOf, getProvider, keyOf } from './catalog';
import type { Harness, ProviderDef } from './types';

export type ChatTurn = { role: 'user' | 'assistant'; content: string };
export type StreamResult = { model: string; note?: string };

/** Lỗi đã dịch sang lời đời thường, để hiện cho người dùng. */
export class ModelError extends Error {}

export function isSimulated(h: Harness): boolean {
  return getProvider(h).kind === 'mo-phong';
}

/** null nếu gọi được; ngược lại là lý do bằng lời đời thường. */
export function providerReady(h: Harness): string | null {
  const p = getProvider(h);
  if (p.kind === 'mo-phong') return null;
  if (!h.model.model.trim()) return `Chưa chọn model của ${p.name}.`;
  if (p.kind === 'openai' && !baseUrlOf(h, p)) return `Chưa có Base URL cho ${p.name}.`;
  if (!p.keyOptional && !keyOf(h, p)) return `Chưa nhập khóa ${p.name} ở tab Model.`;
  return null;
}

export function modelLabel(h: Harness): string {
  return isSimulated(h) ? 'Mô phỏng' : h.model.model || 'chưa chọn model';
}

export async function streamModel(
  h: Harness,
  system: string,
  turns: ChatTurn[],
  onText: (delta: string) => void,
  signal: AbortSignal,
): Promise<StreamResult> {
  const sig = AbortSignal.any([signal, AbortSignal.timeout(h.api.timeoutSec * 1000)]);
  const messages = turns.filter((t) => t.content.trim());
  const p = getProvider(h);
  if (p.kind === 'anthropic') return streamAnthropic(h, p, system, messages, onText, sig);
  if (p.kind === 'openai') return streamOpenAICompatible(h, p, system, messages, onText, sig);
  throw new ModelError('Đang ở chế độ mô phỏng.');
}

async function streamAnthropic(h: Harness, p: ProviderDef, system: string, messages: ChatTurn[], onText: (d: string) => void, signal: AbortSignal): Promise<StreamResult> {
  // Chỉ tải SDK khi thật sự gọi Anthropic, để trang chat mở nhanh ở chế độ mô phỏng.
  let Anthropic: typeof AnthropicClient;
  try {
    Anthropic = (await import('@anthropic-ai/sdk')).default;
  } catch {
    throw new ModelError('Không tải được thư viện Anthropic.');
  }
  const client = new Anthropic({ apiKey: keyOf(h, p), dangerouslyAllowBrowser: true, maxRetries: 1 });
  try {
    const stream = client.beta.messages.stream(
      {
        model: h.model.model,
        max_tokens: h.model.maxTokens,
        system,
        messages,
        output_config: { effort: h.model.effort },
        // Bị từ chối vì chính sách thì API tự chạy lại trên mô hình dự phòng trong cùng lần gọi.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      },
      { signal },
    );
    stream.on('text', (delta) => onText(delta));
    const final = await stream.finalMessage();
    if (final.stop_reason === 'refusal') return { model: final.model, note: 'Mô hình từ chối trả lời yêu cầu này.' };
    if (final.stop_reason === 'max_tokens') return { model: final.model, note: 'Câu trả lời bị cắt vì chạm giới hạn token.' };
    return { model: final.model };
  } catch (e) {
    throw new ModelError(explainAnthropic(Anthropic, e, signal));
  }
}

function explainAnthropic(Anthropic: typeof AnthropicClient, e: unknown, signal: AbortSignal): string {
  if (signal.aborted) return signal.reason instanceof DOMException && signal.reason.name === 'TimeoutError' ? 'Quá thời gian chờ mô hình.' : 'Đã dừng.';
  if (e instanceof Anthropic.AuthenticationError) return 'Khóa Anthropic không hợp lệ.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'Khóa không có quyền dùng model này.';
  if (e instanceof Anthropic.NotFoundError) return 'Không tìm thấy model. Kiểm tra tên model.';
  if (e instanceof Anthropic.RateLimitError) return 'Bị giới hạn tốc độ, thử lại sau ít phút.';
  if (e instanceof Anthropic.BadRequestError) return `Yêu cầu bị từ chối: ${e.message}`;
  if (e instanceof Anthropic.APIConnectionError) return 'Không kết nối được tới Anthropic.';
  if (e instanceof Anthropic.APIError) return `Lỗi từ Anthropic (${e.status ?? '?'}).`;
  return 'Lỗi không xác định khi gọi mô hình.';
}

// Nhà cung cấp kiểu OpenAI (ZenMux, OpenRouter, Ollama…): POST /chat/completions, stream dạng SSE.
async function streamOpenAICompatible(h: Harness, p: ProviderDef, system: string, messages: ChatTurn[], onText: (d: string) => void, signal: AbortSignal): Promise<StreamResult> {
  const base = baseUrlOf(h, p);
  const key = keyOf(h, p);
  let res: Response;
  try {
    res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({
        model: h.model.model,
        stream: true,
        max_tokens: h.model.maxTokens,
        messages: [{ role: 'system', content: system }, ...messages],
      }),
    });
  } catch {
    throw new ModelError(signal.aborted ? 'Quá thời gian chờ hoặc đã dừng.' : `Không kết nối được tới ${base} (mạng hoặc CORS).`);
  }
  if (!res.ok || !res.body) {
    const detail = (await res.text().catch(() => '')).slice(0, 160);
    throw new ModelError(res.status === 401 ? (key ? 'Khóa API không hợp lệ.' : 'Model này cần khóa API.') : `Nhà cung cấp trả lỗi ${res.status}${detail ? `: ${detail}` : ''}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let model = h.model.model;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        const data = line.replace(/^data:\s?/, '').trim();
        if (!line.startsWith('data:') || !data || data === '[DONE]') continue;
        try {
          const chunk = JSON.parse(data) as { model?: string; choices?: { delta?: { content?: string } }[] };
          if (chunk.model) model = chunk.model;
          const delta = chunk.choices?.[0]?.delta?.content;
          if (delta) onText(delta);
        } catch {
          // dòng SSE không phải JSON (keep-alive): bỏ qua
        }
      }
    }
  } catch {
    throw new ModelError(signal.aborted ? 'Đã dừng hoặc quá thời gian chờ.' : 'Mất kết nối giữa chừng.');
  }
  return { model };
}

/** Tải danh sách model từ provider: GET {baseUrl}/models (kiểu OpenAI) hoặc Models API của Anthropic. */
export async function fetchModels(h: Harness, p: ProviderDef): Promise<string[]> {
  const signal = AbortSignal.timeout(15_000);
  const key = keyOf(h, p);
  if (p.kind === 'anthropic') {
    if (!key) throw new ModelError('Cần khóa Anthropic để tải danh sách model.');
    const Anthropic = (await import('@anthropic-ai/sdk')).default;
    const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 1 });
    try {
      const ids: string[] = [];
      for await (const m of client.models.list({ limit: 100 }, { signal })) ids.push(m.id);
      return ids;
    } catch (e) {
      throw new ModelError(explainAnthropic(Anthropic, e, signal));
    }
  }
  const base = baseUrlOf(h, p);
  if (!base) throw new ModelError('Chưa có Base URL.');
  let res: Response;
  try {
    res = await fetch(`${base}/models`, { signal, headers: key ? { authorization: `Bearer ${key}` } : {} });
  } catch {
    throw new ModelError(signal.aborted ? 'Quá thời gian chờ.' : `Không kết nối được tới ${base} (mạng hoặc CORS).`);
  }
  if (!res.ok) throw new ModelError(res.status === 401 ? 'Cần khóa API để tải danh sách.' : `Provider trả lỗi ${res.status}.`);
  const body = (await res.json().catch(() => null)) as { data?: { id?: unknown }[]; models?: { id?: unknown; name?: unknown }[] } | null;
  const list = body?.data ?? body?.models ?? [];
  const ids = list.map((m) => String((m as { id?: unknown }).id ?? (m as { name?: unknown }).name ?? '')).filter(Boolean);
  if (!ids.length) throw new ModelError('Provider không trả về model nào.');
  return ids.sort();
}
