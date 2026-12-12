import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, ChevronRight, RefreshCw } from 'lucide-react';
import type { Run } from '@bark/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { initReviewToken, reviewApi } from '@/features/review/api';

const PROFILE_LABELS: Record<Run['profile'], string> = {
  office: 'Văn phòng',
  dev: 'Lập trình',
};

const STATUS_LABELS: Record<Run['status'], string> = {
  starting: 'Đang khởi động',
  running: 'Đang chạy',
  paused: 'Đang tạm dừng',
  ended: 'Đã kết thúc',
  rolled_back: 'Đã quay lại như cũ',
};

const STATUS_VARIANTS: Record<Run['status'], 'default' | 'secondary' | 'outline' | 'destructive'> = {
  starting: 'outline',
  running: 'default',
  paused: 'secondary',
  ended: 'outline',
  rolled_back: 'outline',
};

function formatCreatedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
}

export default function RunsPage() {
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    const token = initReviewToken();
    if (!token) {
      setError('Thiếu mã xác thực phiên duyệt. Hãy mở trang từ đường dẫn do Bark cung cấp.');
      setLoading(false);
      setRuns(null);
      return;
    }
    setLoading(true);
    reviewApi<Run[]>('/runs', token)
      .then((data) => {
        setRuns(data);
        setError(null);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Không tải được danh sách phiên.');
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b pb-5">
        <div className="space-y-1">
          <h1 className="text-3xl font-semibold tracking-tight">Phiên làm việc</h1>
          <p className="text-sm text-muted-foreground">Chọn một phiên để xem hoạt động và duyệt yêu cầu.</p>
        </div>
        <Button variant="outline" className="min-h-11 gap-1.5" disabled={loading} onClick={load}>
          <RefreshCw className={loading ? 'size-4 animate-spin' : 'size-4'} aria-hidden="true" />
          {loading ? 'Đang tải...' : 'Tải lại'}
        </Button>
      </header>

      {loading && !runs ? (
        <div className="space-y-3" aria-label="Đang tải danh sách phiên">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : error ? (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="size-5" />
              Không tải được danh sách phiên
            </CardTitle>
            <CardDescription>{error}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={load}>
              Thử lại
            </Button>
          </CardContent>
        </Card>
      ) : !runs?.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Chưa có phiên nào</CardTitle>
            <CardDescription>
              Khi trợ lý AI bắt đầu chạy, phiên làm việc sẽ xuất hiện tại đây để chị duyệt.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="space-y-3">
          {runs.map((run) => (
            <Link
              key={run.id}
              to={`/review/${encodeURIComponent(run.id)}`}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-primary/45 hover:bg-accent/40 sm:p-5"
            >
              <div className="min-w-0 max-w-full space-y-1">
                <p className="font-mono text-sm font-semibold">{run.id}</p>
                <p className="break-all text-sm text-muted-foreground">{run.workspace}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{PROFILE_LABELS[run.profile]}</Badge>
                <Badge variant={STATUS_VARIANTS[run.status]} className={run.status === 'running' ? 'border-bark-safe/25 bg-bark-safe/10 text-bark-safe' : undefined}>
                  {STATUS_LABELS[run.status]}
                </Badge>
                <time dateTime={run.createdAt} className="text-xs text-muted-foreground">
                  {formatCreatedAt(run.createdAt)}
                </time>
                <ChevronRight className="size-4 text-muted-foreground" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
