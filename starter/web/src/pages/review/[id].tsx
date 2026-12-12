import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import type { Effect, RunDetail } from '@bark/shared';
import { ReviewView } from '@/features/review/ReviewView';
import { SAMPLE_EFFECTS, SAMPLE_MAIL, SAMPLE_RUN } from '@/features/review/sample';

export default function ReviewPage() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const demoState = searchParams.get('demoState');

  const [run, setRun] = useState<RunDetail>({
    ...SAMPLE_RUN,
    id: id ?? SAMPLE_RUN.id,
  });
  const [effects, setEffects] = useState<Effect[]>(SAMPLE_EFFECTS);

  function handleRetry() {
    if (demoState) {
      const next = new URLSearchParams(searchParams);
      next.delete('demoState');
      setSearchParams(next);
    }
    setRun({ ...SAMPLE_RUN, id: id ?? SAMPLE_RUN.id });
    setEffects(SAMPLE_EFFECTS);
    toast.success('Đã tải lại dữ liệu mẫu');
  }

  async function handleApprove(effectId: string) {
    setEffects((prev) =>
      prev.map((ef) => (ef.id === effectId ? { ...ef, status: 'approved' } : ef)),
    );
    toast.success('Đã cho phép hành động (dữ liệu mẫu)');
  }

  async function handleDeny(effectId: string) {
    setEffects((prev) =>
      prev.map((ef) => (ef.id === effectId ? { ...ef, status: 'denied' } : ef)),
    );
    toast.success('Đã từ chối hành động. Tiền của chị không đi đâu cả.');
  }

  async function handleRollback() {
    setRun((prev) => ({ ...prev, status: 'rolled_back' }));
    setEffects((prev) =>
      prev.map((ef) => (ef.status === 'held' ? { ...ef, status: 'denied' } : ef)),
    );
    toast.success('Đã quay lại như lúc nãy. Thư mục gốc còn nguyên.');
  }

  async function handleApplySafe() {
    toast.info('Tính năng áp các thay đổi an toàn thuộc giai đoạn P1b.');
  }

  async function handleLoadSource() {
    return SAMPLE_MAIL;
  }

  return (
    <ReviewView
      run={demoState === 'empty' ? null : run}
      effects={demoState === 'empty' ? [] : effects}
      loading={demoState === 'loading'}
      error={demoState === 'error' ? 'Không thể kết nối tới Bark Control (mô phỏng lỗi).' : null}
      onRetry={handleRetry}
      onApprove={handleApprove}
      onDeny={handleDeny}
      onRollback={handleRollback}
      onApplySafe={handleApplySafe}
      onLoadSource={handleLoadSource}
    />
  );
}
