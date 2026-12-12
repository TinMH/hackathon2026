import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, ChevronRight, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Run } from '@bark/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { initReviewToken, reviewApi } from '@/features/review/api';
import { intlLocale } from '@/i18n';

const STATUS_VARIANTS: Record<Run['status'], 'default' | 'secondary' | 'outline' | 'destructive'> = {
  starting: 'outline',
  running: 'default',
  paused: 'secondary',
  ended: 'outline',
  rolled_back: 'outline',
};

function formatCreatedAt(value: string, lang: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(intlLocale(lang), { dateStyle: 'short', timeStyle: 'short' });
}

// Lỗi tự sinh ở web dùng khóa dịch; lỗi máy chủ trả về thì hiện nguyên văn.
type LoadError = { key: 'missingToken' | 'loadFailed' } | { message: string };

export default function RunsPage() {
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadError | null>(null);
  const { t, i18n } = useTranslation('runs');

  const load = useCallback(() => {
    const token = initReviewToken();
    if (!token) {
      setError({ key: 'missingToken' });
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
        setError(err instanceof Error ? { message: err.message } : { key: 'loadFailed' });
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <CardTitle className="text-2xl font-semibold tracking-tight">{t('title')}</CardTitle>
            <CardDescription>{t('description')}</CardDescription>
          </div>
          <Button variant="outline" className="gap-1.5" disabled={loading} onClick={load}>
            <RefreshCw className={loading ? 'size-4 animate-spin' : 'size-4'} />
            {loading ? t('loading') : t('reload')}
          </Button>
        </CardHeader>
      </Card>

      {loading && !runs ? (
        <div className="space-y-3" aria-label={t('loadingAria')}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : error ? (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="size-5" />
              {t('error.title')}
            </CardTitle>
            <CardDescription>{'key' in error ? t(`error.${error.key}`) : error.message}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={load}>
              {t('error.retry')}
            </Button>
          </CardContent>
        </Card>
      ) : !runs?.length ? (
        <Card>
          <CardHeader>
            <CardTitle>{t('empty.title')}</CardTitle>
            <CardDescription>
              {t('empty.description')}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="space-y-3">
          {runs.map((run) => (
            <Link
              key={run.id}
              to={`/review/${encodeURIComponent(run.id)}`}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 shadow-xs transition-colors hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <div className="min-w-0 max-w-full space-y-1">
                <p className="font-mono text-sm font-semibold">{run.id}</p>
                <p className="break-all text-sm text-muted-foreground">{run.workspace}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{t(`profile.${run.profile}`)}</Badge>
                <Badge variant={STATUS_VARIANTS[run.status]}>{t(`status.${run.status}`)}</Badge>
                <time dateTime={run.createdAt} className="text-xs text-muted-foreground">
                  {formatCreatedAt(run.createdAt, i18n.language)}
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
