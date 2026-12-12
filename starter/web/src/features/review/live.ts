import type { Effect, Run } from '@bark/shared';

/** Replace an effect by `id` or append it, keeping list sorted by `seq` ascending. */
export function upsertEffect(list: Effect[], incoming: Effect): Effect[] {
  const idx = list.findIndex((ef) => ef.id === incoming.id);
  const next = idx >= 0 ? list.map((ef, i) => (i === idx ? incoming : ef)) : [...list, incoming];
  return next.sort((a, b) => a.seq - b.seq);
}

export type SubscribeReviewEventsOpts = {
  runId: string;
  token: string;
  onEffect: (effect: Effect) => void;
  onRun: (run: Run) => void;
  onReconnect?: () => void;
};

/**
 * Open an SSE subscription to `/api/events?run=:id&t=:token` with automatic
 * exponential-backoff reconnect (1s -> 2s -> 4s -> max 10s).
 */
export function subscribeReviewEvents({
  runId,
  token,
  onEffect,
  onRun,
  onReconnect,
}: SubscribeReviewEventsOpts): () => void {
  let closed = false;
  let source: EventSource | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let backoffMs = 1000;
  let hadError = false;

  const url = `/api/events?run=${encodeURIComponent(runId)}&t=${encodeURIComponent(token)}`;

  function connect() {
    if (closed) return;
    source = new EventSource(url);

    source.onopen = () => {
      backoffMs = 1000;
      if (hadError) {
        hadError = false;
        onReconnect?.();
      }
    };

    source.addEventListener('effect', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent<string>).data) as Effect;
        onEffect(parsed);
      } catch {
        // Ignore malformed SSE payload
      }
    });

    source.addEventListener('run', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent<string>).data) as Run;
        onRun(parsed);
      } catch {
        // Ignore malformed SSE payload
      }
    });

    source.onerror = () => {
      if (closed) return;
      hadError = true;
      source?.close();
      source = null;
      if (timer) clearTimeout(timer);
      const delay = backoffMs;
      backoffMs = Math.min(backoffMs * 2, 10_000);
      timer = setTimeout(connect, delay);
    };
  }

  connect();

  return () => {
    closed = true;
    if (timer) clearTimeout(timer);
    source?.close();
    source = null;
  };
}
