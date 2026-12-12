import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, ChevronRight, RefreshCw } from 'lucide-react';
import type { Run } from '@bark/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { initReviewToken, reviewApi } from '@/features/review/api';
import { useApi } from '@/lib/api';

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
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const { data: health, loading: checking, error: healthError, reload: checkHealth } = useApi<{ ok: boolean; time: string }>('/health');
  const search = query.trim().toLocaleLowerCase('vi');
  const visibleRuns = (runs ?? []).filter((run) =>
    (filter === 'all' || run.status === filter) &&
    `${run.id} ${run.workspace} ${PROFILE_LABELS[run.profile]}`.toLocaleLowerCase('vi').includes(search),
  );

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

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold">Control API</span>
          <Badge variant={healthError ? 'destructive' : 'outline'} role="status">
            {checking ? 'Đang kiểm tra…' : healthError || !health?.ok ? 'Không kết nối được' : 'Đang hoạt động'}
          </Badge>
          {!checking && !healthError && health?.ok && (
            <span className="text-xs text-muted-foreground">Kiểm tra lúc {formatCreatedAt(health.time)}</span>
          )}
        </div>
        <Button variant="outline" disabled={checking} onClick={() => void checkHealth()}>Kiểm tra kết nối</Button>
      </div>

      <details className="rounded-xl border bg-card px-4 py-3 text-sm">
        <summary className="cursor-pointer font-medium">Khởi chạy một phiên</summary>
        <p className="mt-2 text-muted-foreground">Để chạy ca cô Lan, bật Docker Desktop và chạy lệnh từ thư mục <code>starter</code>. Dán nguyên link duyệt CLI in ra vào trình duyệt.</p>
        <code className="mt-2 block break-all rounded-md bg-muted px-3 py-2">npm run scenario -- co-lan</code>
      </details>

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
          <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
            <label className="grid gap-1.5 text-sm font-medium">Tìm phiên
              <input type="search" className="min-h-11 rounded-lg border border-input bg-card px-3 font-normal" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Mã phiên hoặc thư mục" />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">Trạng thái
              <select className="min-h-11 rounded-lg border border-input bg-card px-3 font-normal" value={filter} onChange={(event) => setFilter(event.target.value)}>
                <option value="all">Tất cả trạng thái</option>
                {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>
          {visibleRuns.length === 0 && <p role="status" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Không có phiên nào khớp bộ lọc.</p>}
          {visibleRuns.map((run) => (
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
