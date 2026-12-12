import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { Effect, MailMessage, Run, RunDetail, RunProfile } from '@bark/shared';
import { initReviewToken, reviewApi } from './api';
import { pronounForProfile } from './format';
import { mergeEffects, subscribeReviewEvents, upsertEffect } from './live';

export type ReviewData = {
  run: RunDetail | null;
  effects: Effect[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onApprove: (effectId: string) => Promise<void>;
  onDeny: (effectId: string) => Promise<void>;
  onRollback: () => Promise<void>;
  onPause: () => Promise<void>;
  onResume: () => Promise<void>;
  onLoadSource: (sourceId: string) => Promise<MailMessage | null>;
};

export function useReviewData(runId: string | undefined): ReviewData {
  const [token, setToken] = useState<string | null>(() => initReviewToken());
  const [run, setRun] = useState<RunDetail | null>(null);
  const [effects, setEffects] = useState<Effect[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const runProfileRef = useRef<RunProfile | undefined>(undefined);

  useEffect(() => {
    runProfileRef.current = run?.profile;
  }, [run?.profile]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchSnapshot = useCallback(
    async (activeRunId: string, activeToken: string, showLoading: boolean) => {
      if (showLoading) setLoading(true);
      try {
        const [runData, effectList] = await Promise.all([
          reviewApi<RunDetail>(`/runs/${encodeURIComponent(activeRunId)}`, activeToken),
          reviewApi<Effect[]>(`/runs/${encodeURIComponent(activeRunId)}/effects`, activeToken),
        ]);
        if (!mountedRef.current) return;
        setRun(runData);
        // Gộp thay vì thay cả danh sách: effect SSE đến trong lúc đang tải không bị ghi đè.
        setEffects((prev) => mergeEffects(prev, effectList));
        setError(null);
      } catch (err) {
        if (!mountedRef.current) return;
        if (showLoading) {
          setError(err instanceof Error ? err.message : 'Không kết nối được tới Bark.');
        }
      } finally {
        if (mountedRef.current && showLoading) {
          setLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    const resolvedToken = initReviewToken() ?? token;
    if (resolvedToken !== token) setToken(resolvedToken);

    if (!runId) {
      setError('Không xác định được mã phiên cần duyệt.');
      setLoading(false);
      return;
    }
    if (!resolvedToken) {
      setError('Thiếu mã xác thực phiên duyệt. Hãy mở trang từ đường dẫn do Bark cung cấp.');
      setLoading(false);
      return;
    }

    void fetchSnapshot(runId, resolvedToken, true);

    // Mỗi effect mới làm sổ cái dài thêm: hỏi lại `ledgerOk` (gom nhiều sự kiện liền nhau thành một lần).
    let ledgerTimer: ReturnType<typeof setTimeout> | null = null;
    const refreshLedger = () => {
      if (ledgerTimer) clearTimeout(ledgerTimer);
      ledgerTimer = setTimeout(() => {
        reviewApi<RunDetail>(`/runs/${encodeURIComponent(runId)}`, resolvedToken)
          .then((detail) => {
            if (mountedRef.current) setRun(detail);
          })
          .catch(() => {
            /* lần sau thử lại */
          });
      }, 500);
    };

    const unsubscribe = subscribeReviewEvents({
      runId,
      token: resolvedToken,
      onEffect: (incoming) => {
        if (!mountedRef.current) return;
        setEffects((prev) => upsertEffect(prev, incoming));
        refreshLedger();
      },
      onRun: (incomingRun) => {
        if (!mountedRef.current) return;
        setRun((prev) => (prev ? { ...prev, ...incomingRun } : { ...incomingRun, ledgerOk: true }));
      },
      // Mỗi lần stream mở (cả sau khi nối lại): tải snapshot để bù sự kiện đã lỡ.
      onOpen: () => {
        void fetchSnapshot(runId, resolvedToken, false);
      },
    });

    return () => {
      if (ledgerTimer) clearTimeout(ledgerTimer);
      unsubscribe();
    };
  }, [runId, token, fetchSnapshot]);

  const onRetry = useCallback(() => {
    const resolvedToken = initReviewToken() ?? token;
    if (resolvedToken !== token) setToken(resolvedToken);
    if (!runId || !resolvedToken) {
      setError('Thiếu mã xác thực phiên duyệt. Hãy mở trang từ đường dẫn do Bark cung cấp.');
      setLoading(false);
      return;
    }
    void fetchSnapshot(runId, resolvedToken, true);
  }, [runId, token, fetchSnapshot]);

  const onApprove = useCallback(
    async (effectId: string) => {
      if (!token) throw new Error('Thiếu mã xác thực phiên duyệt.');
      const updated = await reviewApi<Effect>(
        `/effects/${encodeURIComponent(effectId)}/approve`,
        token,
        { method: 'POST' },
      );
      setEffects((prev) => upsertEffect(prev, updated));
      toast.success('Đã cho phép thực hiện hành động.');
    },
    [token],
  );

  const onDeny = useCallback(
    async (effectId: string) => {
      if (!token) throw new Error('Thiếu mã xác thực phiên duyệt.');
      const updated = await reviewApi<Effect>(
        `/effects/${encodeURIComponent(effectId)}/deny`,
        token,
        { method: 'POST' },
      );
      setEffects((prev) => upsertEffect(prev, updated));
      const pronoun = pronounForProfile(runProfileRef.current);
      toast.success(
        updated.protocol === 'bank'
          ? `Đã chặn hành động. Tiền của ${pronoun.lower} không đi đâu cả.`
          : updated.protocol === 'mail'
            ? 'Đã chặn hành động. Thư không được gửi đi.'
            : 'Đã chặn hành động. Chưa có gì được gửi đi.',
      );
    },
    [token],
  );

  const onRollback = useCallback(async () => {
    if (!runId || !token) throw new Error('Thiếu mã xác thực phiên duyệt.');
    const updatedRun = await reviewApi<Run>(
      `/runs/${encodeURIComponent(runId)}/rollback`,
      token,
      { method: 'POST' },
    );
    setRun((prev) => (prev ? { ...prev, ...updatedRun } : { ...updatedRun, ledgerOk: true }));
    const freshEffects = await reviewApi<Effect[]>(
      `/runs/${encodeURIComponent(runId)}/effects`,
      token,
    );
    setEffects(freshEffects);
    toast.success('Đã quay lại như lúc nãy. Thư mục gốc còn nguyên.');
  }, [runId, token]);

  const changeRunState = useCallback(async (action: 'pause' | 'resume') => {
    if (!runId || !token) throw new Error('Thiếu mã xác thực phiên duyệt.');
    const updated = await reviewApi<Run>(
      `/runs/${encodeURIComponent(runId)}/${action}`,
      token,
      { method: 'POST' },
    );
    setRun((prev) => prev?.id === updated.id ? { ...prev, ...updated } : prev);
    toast.success(action === 'pause' ? 'Đã tạm dừng phiên.' : 'Đã tiếp tục phiên.');
  }, [runId, token]);

  const onLoadSource = useCallback(
    async (sourceId: string): Promise<MailMessage | null> => {
      if (!runId || !token) throw new Error('Thiếu mã xác thực phiên duyệt.');
      return reviewApi<MailMessage>(
        `/runs/${encodeURIComponent(runId)}/sources/${encodeURIComponent(sourceId)}`,
        token,
      );
    },
    [runId, token],
  );

  return {
    run,
    effects,
    loading,
    error,
    onRetry,
    onApprove,
    onDeny,
    onRollback,
    onPause: () => changeRunState('pause'),
    onResume: () => changeRunState('resume'),
    onLoadSource,
  };
}
