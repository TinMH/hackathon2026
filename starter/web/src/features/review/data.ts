import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import type { Effect, MailMessage, RunDetail } from '@bark/shared';
import { SAMPLE_EFFECTS, SAMPLE_MAIL, SAMPLE_RUN } from './sample';

export type ReviewData = {
  run: RunDetail | null;
  effects: Effect[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onApprove: (effectId: string) => Promise<void>;
  onDeny: (effectId: string) => Promise<void>;
  onRollback: () => Promise<void>;
  onLoadSource: (sourceId: string) => Promise<MailMessage | null>;
};

export function useReviewData(runId: string | undefined): ReviewData {
  const [searchParams, setSearchParams] = useSearchParams();
  const demoState = searchParams.get('demoState');

  const [run, setRun] = useState<RunDetail>({
    ...SAMPLE_RUN,
    id: runId ?? SAMPLE_RUN.id,
  });
  const [effects, setEffects] = useState<Effect[]>(SAMPLE_EFFECTS);

  function onRetry() {
    if (demoState) {
      const next = new URLSearchParams(searchParams);
      next.delete('demoState');
      setSearchParams(next);
    }
    setRun({ ...SAMPLE_RUN, id: runId ?? SAMPLE_RUN.id });
    setEffects(SAMPLE_EFFECTS);
    toast.success('Đã tải lại dữ liệu phiên làm việc');
  }

  async function onApprove(effectId: string) {
    setEffects((prev) =>
      prev.map((ef) => (ef.id === effectId ? { ...ef, status: 'approved' } : ef)),
    );
    toast.success('Đã cho phép thực hiện hành động');
  }

  async function onDeny(effectId: string) {
    setEffects((prev) =>
      prev.map((ef) => (ef.id === effectId ? { ...ef, status: 'denied' } : ef)),
    );
    toast.success('Đã chặn hành động. Tiền của chị không đi đâu cả.');
  }

  async function onRollback() {
    setRun((prev) => ({ ...prev, status: 'rolled_back' }));
    setEffects((prev) =>
      prev.map((ef) => (ef.status === 'held' ? { ...ef, status: 'denied' } : ef)),
    );
    toast.success('Đã quay lại như lúc nãy. Thư mục gốc còn nguyên.');
  }

  async function onLoadSource() {
    return SAMPLE_MAIL;
  }

  return {
    run: demoState === 'empty' ? null : run,
    effects: demoState === 'empty' ? [] : effects,
    loading: demoState === 'loading',
    error: demoState === 'error' ? 'Không kết nối được tới Bark.' : null,
    onRetry,
    onApprove,
    onDeny,
    onRollback,
    onLoadSource,
  };
}
