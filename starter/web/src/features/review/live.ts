import type { Effect, Run } from '@bark/shared';

/** Replace an effect by `id` or append it, keeping list sorted by `seq` ascending. */
export function upsertEffect(list: Effect[], incoming: Effect): Effect[] {
  const idx = list.findIndex((ef) => ef.id === incoming.id);
  const current = list[idx];
  if (current && (
    (incoming.status === 'held' && current.status !== 'held') ||
    (incoming.status === 'approved' && current.status === 'sent') ||
    (current.delivery && !incoming.delivery)
  )) {
    return list;
  }
  const next = idx >= 0 ? list.map((ef, i) => (i === idx ? incoming : ef)) : [...list, incoming];
  return next.sort((a, b) => a.seq - b.seq);
}

/** Gộp snapshot vào danh sách hiện có: không làm mất effect SSE vừa đẩy tới trong lúc snapshot đang tải. */
export function mergeEffects(current: Effect[], snapshot: Effect[]): Effect[] {
  return snapshot.reduce((acc, ef) => upsertEffect(acc, ef), current);
}

/**
 * Control gửi `event: ping` mỗi 15 giây (server/src/services/sse.ts, PING_MS).
 * Quá khoảng này không nhận sự kiện nào thì coi kết nối đã chết và nối lại: qua proxy của Vite,
 * Control tắt thì trình duyệt không nhận lỗi nên `onerror` không bao giờ chạy.
 */
export const STALE_MS = 35_000;

export type SubscribeReviewEventsOpts = {
  runId: string;
  token: string;
  onEffect: (effect: Effect) => void;
  onRun: (run: Run) => void;
  /** Mỗi lần stream mở (cả lần đầu): tải snapshot để bù sự kiện đã lỡ. */
  onOpen?: () => void;
  staleMs?: number;
};

/**
 * Open an SSE subscription to `/api/events?run=:id&t=:token` with automatic
 * exponential-backoff reconnect (1s -> 2s -> 4s -> max 10s), and a watchdog that
 * reconnects when no event (`effect`, `run`, `ping`) arrives within `staleMs`.
 */
export function subscribeReviewEvents({
  runId,
  token,
  onEffect,
  onRun,
  onOpen,
  staleMs = STALE_MS,
}: SubscribeReviewEventsOpts): () => void {
  let closed = false;
  let source: EventSource | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let watchdog: ReturnType<typeof setTimeout> | null = null;
  let backoffMs = 1000;

  const url = `/api/events?run=${encodeURIComponent(runId)}&t=${encodeURIComponent(token)}`;

  function clearWatchdog() {
    if (watchdog) clearTimeout(watchdog);
    watchdog = null;
  }

  /** Có tín hiệu sống: hẹn lại đồng hồ. */
  function alive() {
    clearWatchdog();
    watchdog = setTimeout(() => reconnect(), staleMs);
  }

  function reconnect() {
    if (closed) return;
    clearWatchdog();
    source?.close();
    source = null;
    if (retryTimer) clearTimeout(retryTimer);
    const delay = backoffMs;
    backoffMs = Math.min(backoffMs * 2, 10_000);
    retryTimer = setTimeout(connect, delay);
  }

  function connect() {
    if (closed) return;
    retryTimer = null;
    const es = new EventSource(url);
    source = es;
    // Mở mãi không xong (proxy treo) cũng phải nối lại.
    alive();

    es.onopen = () => {
      if (source !== es) return;
      backoffMs = 1000;
      alive();
      onOpen?.();
    };

    es.addEventListener('ping', () => {
      if (source === es) alive();
    });

    es.addEventListener('effect', (ev) => {
      if (source !== es) return;
      alive();
      try {
        const parsed = JSON.parse((ev as MessageEvent<string>).data) as Effect;
        if (parsed.runId === runId) onEffect(parsed);
      } catch {
        // Ignore malformed SSE payload
      }
    });

    es.addEventListener('run', (ev) => {
      if (source !== es) return;
      alive();
      try {
        const parsed = JSON.parse((ev as MessageEvent<string>).data) as Run;
        if (parsed.id === runId) onRun(parsed);
      } catch {
        // Ignore malformed SSE payload
      }
    });

    es.onerror = () => {
      if (source === es) reconnect();
    };
  }

  connect();

  return () => {
    closed = true;
    clearWatchdog();
    if (retryTimer) clearTimeout(retryTimer);
    source?.close();
    source = null;
  };
}
