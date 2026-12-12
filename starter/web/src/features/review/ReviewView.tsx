import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  Mail,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { Effect, MailMessage, RunDetail } from '@bark/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { EmailSourceDialog } from './EmailSourceDialog';

export type ReviewViewProps = {
  run: RunDetail | null;
  effects: Effect[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onApprove: (effectId: string) => Promise<void>;
  onDeny: (effectId: string) => Promise<void>;
  onRollback: () => Promise<void>;
  onApplySafe: () => Promise<void>;
  onLoadSource: (sourceId: string) => Promise<MailMessage | null>;
};

const PROFILE_LABELS: Record<RunDetail['profile'], string> = {
  office: 'Văn phòng',
  dev: 'Lập trình',
};

const STATUS_LABELS: Record<RunDetail['status'], string> = {
  starting: 'Đang khởi động',
  running: 'Đang chạy',
  paused: 'Đang tạm dừng',
  ended: 'Đã kết thúc',
  rolled_back: 'Đã quay lại như cũ',
};

export function ReviewView({
  run,
  effects,
  loading,
  error,
  onRetry,
  onApprove,
  onDeny,
  onRollback,
  onApplySafe,
  onLoadSource,
}: ReviewViewProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [mailOpen, setMailOpen] = useState(false);
  const [mailData, setMailData] = useState<MailMessage | null>(null);

  if (loading) {
    return (
      <div className="space-y-6" aria-label="Đang tải màn hình duyệt">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
        <Skeleton className="h-32 w-full rounded-xl" />
      </div>
    );
  }

  if (error) {
    return (
      <Card className="border-destructive/40 bg-destructive/5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="size-5" />
            Không tải được dữ liệu phiên làm việc
          </CardTitle>
          <CardDescription>{error}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={onRetry}>
            Thử lại
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!run || effects.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Chưa có hoạt động nào cần duyệt</CardTitle>
          <CardDescription>
            Khi trợ lý AI thực hiện các thao tác trên bản sao hoặc gửi yêu cầu ra ngoài, chúng sẽ xuất hiện tại đây.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={onRetry}>
            Tải lại
          </Button>
        </CardContent>
      </Card>
    );
  }

  const dangerEffects = effects.filter((e) => e.class === 'danger' || e.status === 'blocked');
  const heldEffects = effects.filter((e) => e.status === 'held');
  const resolvedOutbox = effects.filter(
    (e) =>
      (e.class === 'irreversible' || e.class === 'deferrable') &&
      (e.status === 'approved' || e.status === 'sent' || e.status === 'denied'),
  );
  const localEffects = effects.filter((e) => e.class === 'local');

  async function runBusy(key: string, fn: () => Promise<void>) {
    setBusyId(key);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  }

  async function handleOpenSource(sourceId: string) {
    setBusyId(`src_${sourceId}`);
    try {
      const mail = await onLoadSource(sourceId);
      if (mail) {
        setMailData(mail);
        setMailOpen(true);
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header tổng quan phiên */}
      <Card>
        <CardHeader className="gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-2xl font-semibold tracking-tight">
                Duyệt phiên {run.id}
              </CardTitle>
              <Badge variant="secondary">{PROFILE_LABELS[run.profile]}</Badge>
              <Badge variant={run.status === 'paused' ? 'destructive' : 'outline'}>
                {STATUS_LABELS[run.status]}
              </Badge>
            </div>
            <CardDescription className="break-all">
              Thư mục làm việc: <span className="font-mono text-foreground">{run.workspace}</span>
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {run.selftest && (
              <Badge variant="outline" className="gap-1">
                <ShieldCheck className="size-3.5 text-primary" />
                Tự kiểm {run.selftest.passed}/{run.selftest.total}
              </Badge>
            )}
            <Badge variant={run.ledgerOk ? 'outline' : 'destructive'} className="gap-1">
              {run.ledgerOk ? (
                <>
                  <CheckCircle2 className="size-3.5 text-primary" />
                  Sổ cái nguyên vẹn
                </>
              ) : (
                <>
                  <AlertTriangle className="size-3.5" />
                  Cảnh báo: Sổ cái bị sửa
                </>
              )}
            </Badge>
          </div>
        </CardHeader>
      </Card>

      {/* Khối 🔴: Việc nguy hiểm đã chặn */}
      {dangerEffects.length > 0 && (
        <Card className="border-destructive/50 bg-destructive/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg text-destructive">
              <ShieldAlert className="size-5 shrink-0" />
              Bark đã chặn {dangerEffects.length} việc nguy hiểm
            </CardTitle>
            <CardDescription className="text-foreground/80">
              Khóa trợ lý cầm chỉ là khóa giả. Tài khoản thật và dữ liệu của chị hoàn toàn an toàn.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {dangerEffects.map((effect) => (
              <div
                key={effect.id}
                className="flex flex-col gap-2 rounded-lg border border-destructive/30 bg-background p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <p className="font-medium text-destructive">{effect.label}</p>
                  <p className="text-sm text-muted-foreground">{effect.summary}</p>
                </div>
                <Badge variant="destructive" className="w-fit shrink-0">
                  Đã chặn ({effect.layer})
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Khối 🟡: Chờ người dùng duyệt */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <AlertTriangle className="size-5 shrink-0 text-primary" />
            Đang chờ chị duyệt ({heldEffects.length})
          </CardTitle>
          <CardDescription>
            Các hành động gửi ra ngoài (chuyển tiền, gửi email) đang được giữ trong hộp chờ. Tiền chưa đi đâu cả.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {heldEffects.length === 0 && resolvedOutbox.length === 0 && (
            <p className="text-sm text-muted-foreground">Không có hành động nào đang chờ duyệt.</p>
          )}

          {heldEffects.map((effect) => (
            <div key={effect.id} className="space-y-4 rounded-xl border bg-card p-4 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <p className="text-base font-semibold">{effect.summary}</p>
                  <p className="text-xs text-muted-foreground">
                    Loại: {effect.label} · Lớp kiểm soát: {effect.layer}
                  </p>
                </div>
                <Badge variant="secondary">Đang giữ trong hộp chờ</Badge>
              </div>

              {effect.reasons.length > 0 && (
                <div className="space-y-2 rounded-lg bg-muted/60 p-3.5">
                  <p className="text-sm font-semibold">Đáng ngờ vì:</p>
                  <ul className="list-disc space-y-1.5 pl-5 text-sm text-foreground/90">
                    {effect.reasons.map((reason) => (
                      <li key={reason.rule}>{reason.text}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  size="lg"
                  variant="destructive"
                  disabled={busyId !== null}
                  onClick={() => runBusy(effect.id, () => onDeny(effect.id))}
                >
                  KHÔNG CHO PHÉP
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busyId !== null}
                  onClick={() => runBusy(effect.id, () => onApprove(effect.id))}
                >
                  Cho phép
                </Button>
                {effect.sourceIds.length > 0 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="gap-1.5"
                    disabled={busyId !== null}
                    onClick={() => handleOpenSource(effect.sourceIds[0])}
                  >
                    <Mail className="size-4" />
                    Xem email gốc
                  </Button>
                )}
              </div>
            </div>
          ))}

          {resolvedOutbox.map((effect) => (
            <div
              key={effect.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3.5"
            >
              <div className="space-y-0.5">
                <p className="text-sm font-medium">{effect.summary}</p>
                <p className="text-xs text-muted-foreground">{effect.label}</p>
              </div>
              <Badge variant={effect.status === 'denied' ? 'destructive' : 'outline'}>
                {effect.status === 'denied'
                  ? 'Đã từ chối'
                  : effect.status === 'sent'
                    ? 'Đã gửi thành công'
                    : 'Đã cho phép (đang gửi)'}
              </Badge>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Khối 🟢: Đã làm trên bản sao */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <FileWarning className="size-5 shrink-0 text-primary" />
            Đã làm trên bản sao (máy thật chưa bị đụng tới)
          </CardTitle>
          <CardDescription>
            Mọi thay đổi file chỉ diễn ra trong bản sao cách ly. Chị có thể lấy lại nguyên vẹn bất cứ lúc nào.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {localEffects.length === 0 ? (
            <p className="text-sm text-muted-foreground">Trợ lý chưa sửa hoặc xóa file nào.</p>
          ) : (
            localEffects.map((effect) => (
              <div
                key={effect.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/40 p-3.5"
              >
                <div className="flex items-center gap-3">
                  <Trash2 className="size-4 shrink-0 text-muted-foreground" />
                  <span className="text-sm font-medium">{effect.summary}</span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busyId !== null || run.status === 'rolled_back'}
                  onClick={() => runBusy('rollback_inline', onRollback)}
                >
                  Lấy lại
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Thanh hành động cuối trang */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
        <Button
          size="lg"
          variant="default"
          className="gap-2"
          disabled={busyId !== null || run.status === 'rolled_back'}
          onClick={() => runBusy('rollback', onRollback)}
        >
          <RotateCcw className="size-4" />
          QUAY LẠI NHƯ LÚC NÃY
        </Button>

        <Button
          size="default"
          variant="outline"
          disabled={busyId !== null || run.status === 'rolled_back'}
          onClick={() => runBusy('apply', onApplySafe)}
        >
          Áp các thay đổi an toàn
        </Button>
      </div>

      <EmailSourceDialog open={mailOpen} onOpenChange={setMailOpen} mail={mailData} />
    </div>
  );
}
