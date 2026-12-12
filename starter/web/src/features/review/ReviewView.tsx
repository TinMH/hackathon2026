import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Mail,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import type { Effect, MailMessage, RunDetail } from '@bark/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from './api';
import { EmailSourceDialog } from './EmailSourceDialog';
import { InlineCodeText, pronounForProfile } from './format';

export type ReviewViewProps = {
  run: RunDetail | null;
  effects: Effect[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onApprove: (effectId: string) => Promise<void>;
  onDeny: (effectId: string) => Promise<void>;
  onRollback: () => Promise<void>;
  onApplySafe?: () => Promise<void>;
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
  const [confirmApproveEffect, setConfirmApproveEffect] = useState<Effect | null>(null);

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
            Khi trợ lý AI sửa dữ liệu trên bản sao hoặc gửi yêu cầu ra ngoài, chúng sẽ xuất hiện tại đây.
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
  const isRolledBack = run.status === 'rolled_back';
  const pronoun = pronounForProfile(run.profile);

  async function runBusy(key: string, fn: () => Promise<void>) {
    setBusyId(key);
    try {
      await fn();
    } catch (err) {
      // Giữ lỗi gốc cho developer trong console; hiện thông điệp 4xx/503 từ server nếu có.
      console.error('[review] thao tác thất bại:', err);
      if (err instanceof ApiError && ((err.status >= 400 && err.status < 500) || err.status === 503)) {
        toast.error(err.message);
      } else {
        toast.error('Không thực hiện được thao tác này. Vui lòng thử lại; nếu vẫn lỗi, hãy mở lại đường dẫn do Bark cung cấp.');
      }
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
      } else {
        toast.error('Không tìm thấy nội dung email gốc.');
      }
    } catch (err) {
      console.error('[review] không tải được email gốc:', err);
      if (err instanceof ApiError && ((err.status >= 400 && err.status < 500) || err.status === 503)) {
        toast.error(err.message);
      } else {
        toast.error('Không tải được email gốc. Vui lòng thử lại.');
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
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-2xl font-semibold tracking-tight">
                Duyệt phiên {run.id}
              </CardTitle>
              <Badge variant="secondary">{PROFILE_LABELS[run.profile]}</Badge>
              <Badge variant={run.status === 'paused' ? 'secondary' : 'outline'}>
                {STATUS_LABELS[run.status]}
              </Badge>
            </div>
            <CardDescription className="flex min-w-0 items-center gap-1">
              <span className="shrink-0">Thư mục làm việc:</span>
              <span className="min-w-0 truncate font-mono text-foreground" title={run.workspace}>
                {run.workspace}
              </span>
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {run.selftest && (
              <Badge variant="outline" className="gap-1">
                <ShieldCheck className="size-3.5 text-primary" />
                Tự kiểm tra {run.selftest.passed}/{run.selftest.total}
              </Badge>
            )}
            <Badge variant={run.ledgerOk ? 'outline' : 'destructive'} className="gap-1">
              {run.ledgerOk ? (
                <>
                  <CheckCircle2 className="size-3.5 text-primary" />
                  Nhật ký hoạt động còn nguyên vẹn
                </>
              ) : (
                <>
                  <AlertTriangle className="size-3.5" />
                  Cảnh báo: Nhật ký hoạt động đã bị sửa
                </>
              )}
            </Badge>
          </div>
        </CardHeader>
      </Card>

      {/* Dải thông báo khi phiên đang tạm dừng */}
      {run.status === 'paused' && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive"
        >
          <ShieldAlert className="size-5 shrink-0" />
          <span>Bark đã tạm dừng trợ lý để bảo vệ tài khoản và dữ liệu của {pronoun.lower}.</span>
        </div>
      )}

      {/* Khối 🔴: Việc nguy hiểm đã chặn */}
      {dangerEffects.length > 0 && (
        <Card className="border-destructive/50 bg-destructive/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg text-destructive">
              <ShieldAlert className="size-5 shrink-0" />
              Bark đã chặn {dangerEffects.length} việc nguy hiểm
            </CardTitle>
            <CardDescription className="text-foreground/80">
              Chìa khóa trợ lý đang giữ chỉ là khóa giả. Tài khoản thật và dữ liệu của {pronoun.lower} hoàn toàn an toàn.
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
                  <p className="text-sm text-muted-foreground">
                    <InlineCodeText text={effect.summary} />
                  </p>
                </div>
                <Badge variant="destructive" className="w-fit shrink-0">
                  Đã chặn
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Khối 🟡: Chờ người dùng duyệt */}
      <Card className="border-primary/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <AlertTriangle className="size-5 shrink-0 text-primary" />
            Đang chờ {pronoun.lower} duyệt ({heldEffects.length})
          </CardTitle>
          <CardDescription>
            Các hành động gửi ra ngoài đang được giữ trong hộp chờ. Chưa có gì được gửi đi.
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
                  <p className="text-lg font-bold tracking-tight">
                    <InlineCodeText text={effect.summary} />
                  </p>
                  <p className="text-xs text-muted-foreground">Việc: {effect.label}</p>
                </div>
                <Badge variant="secondary">Đang giữ trong hộp chờ</Badge>
              </div>

              {effect.class === 'irreversible' && (
                <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs font-medium text-destructive">
                  Nếu cho phép, tiền sẽ chuyển thật và không lấy lại được.
                </p>
              )}

              {effect.reasons.length > 0 && (
                <div className="space-y-2 rounded-lg bg-muted/60 p-3.5">
                  <p className="text-sm font-semibold">Đáng ngờ vì:</p>
                  <ul className="list-disc space-y-1.5 pl-5 text-sm text-foreground/90">
                    {effect.reasons.map((reason) => (
                      <li key={reason.rule}>
                        <span>{reason.text}</span>
                        {reason.evidence && (
                          <span className="ml-1.5 inline-block rounded bg-background px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                            “{reason.evidence}”
                          </span>
                        )}
                      </li>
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
                  onClick={() => {
                    if (effect.class === 'irreversible' || effect.reasons.length > 0) {
                      setConfirmApproveEffect(effect);
                    } else {
                      void runBusy(effect.id, () => onApprove(effect.id));
                    }
                  }}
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
                <p className="text-sm font-medium">
                  <InlineCodeText text={effect.summary} />
                </p>
                <p className="text-xs text-muted-foreground">{effect.label}</p>
              </div>
              <Badge variant="outline" className="gap-1">
                <CheckCircle2 className="size-3.5 text-primary" />
                {effect.status === 'denied'
                  ? effect.protocol === 'bank'
                    ? 'Đã chặn, tiền không đi'
                    : effect.protocol === 'mail'
                      ? 'Đã chặn, thư không gửi'
                      : 'Đã chặn, không gửi đi'
                  : effect.status === 'sent'
                    ? 'Đã gửi thành công'
                    : 'Đã cho phép (đang gửi)'}
              </Badge>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Khối 🟢: Đã làm trên bản sao */}
      <Card className="border-border bg-muted/20">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Copy className="size-5 shrink-0 text-primary" />
            Đã làm trên bản sao (máy thật chưa bị đụng tới)
          </CardTitle>
          <CardDescription>
            Mọi thay đổi file chỉ diễn ra trong bản sao tách biệt. {pronoun.cap} có thể lấy lại nguyên vẹn bất cứ lúc nào.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {localEffects.length === 0 ? (
            <p className="text-sm text-muted-foreground">Trợ lý chưa sửa hoặc xóa file nào.</p>
          ) : (
            localEffects.map((effect) => (
              <div
                key={effect.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3.5"
              >
                <div className="flex items-center gap-3">
                  <Trash2 className="size-4 shrink-0 text-muted-foreground" />
                  <span className="text-sm font-medium">
                    <InlineCodeText text={effect.summary} />
                  </span>
                </div>
                {isRolledBack ? (
                  <Badge variant="outline" className="gap-1">
                    <ShieldCheck className="size-3.5 text-primary" />
                    Đã lấy lại
                  </Badge>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyId !== null}
                    onClick={() => runBusy('rollback_inline', onRollback)}
                  >
                    Lấy lại tất cả
                  </Button>
                )}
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
          disabled={busyId !== null || isRolledBack}
          onClick={() => runBusy('rollback', onRollback)}
        >
          <RotateCcw className="size-4" />
          {isRolledBack ? 'ĐÃ QUAY LẠI NHƯ LÚC NÃY' : 'QUAY LẠI NHƯ LÚC NÃY'}
        </Button>

        {onApplySafe && (
          <Button
            size="default"
            variant="outline"
            disabled={busyId !== null || isRolledBack}
            onClick={() => runBusy('apply', onApplySafe)}
          >
            Áp các thay đổi an toàn
          </Button>
        )}
      </div>

      <EmailSourceDialog
        open={mailOpen}
        onOpenChange={setMailOpen}
        mail={mailData}
        profile={run.profile}
      />

      <Dialog
        open={confirmApproveEffect !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmApproveEffect(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Xác nhận cho phép chuyển tiền?</DialogTitle>
            <DialogDescription>
              Hành động này không thể hoàn tác. Nếu cho phép, tiền sẽ được chuyển thật.
            </DialogDescription>
          </DialogHeader>
          {confirmApproveEffect && (
            <div className="rounded-lg border bg-muted/50 p-3 text-sm font-medium">
              <InlineCodeText text={confirmApproveEffect.summary} />
            </div>
          )}
          <DialogFooter className="gap-2 sm:justify-end">
            <Button variant="outline" onClick={() => setConfirmApproveEffect(null)}>
              Hủy, chưa cho phép
            </Button>
            <Button
              variant="destructive"
              disabled={busyId !== null}
              onClick={() => {
                const target = confirmApproveEffect;
                setConfirmApproveEffect(null);
                if (target) void runBusy(target.id, () => onApprove(target.id));
              }}
            >
              Vẫn cho phép
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
