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
  onPause: () => Promise<void>;
  onResume: () => Promise<void>;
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
  onPause,
  onResume,
  onApplySafe,
  onLoadSource,
}: ReviewViewProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [mailOpen, setMailOpen] = useState(false);
  const [mailData, setMailData] = useState<MailMessage | null>(null);
  const [confirmRollback, setConfirmRollback] = useState(false);
  const [confirmResume, setConfirmResume] = useState(false);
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

  if (!run) {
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
  const sentCount = effects.filter((e) => e.status === 'sent').length;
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
    <div className="mx-auto max-w-5xl space-y-5 sm:space-y-6">
      {/* Header tổng quan phiên */}
      <Card>
        <CardHeader className="gap-4 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Duyệt phiên</h1>
              <Badge variant="secondary">{PROFILE_LABELS[run.profile]}</Badge>
              <Badge variant={run.status === 'paused' ? 'secondary' : 'outline'}>
                {STATUS_LABELS[run.status]}
              </Badge>
            </div>
            <CardDescription className="min-w-0 leading-relaxed">
              <span className="mr-2 font-mono text-foreground [overflow-wrap:anywhere]">{run.id}</span>
              <span className="font-mono [overflow-wrap:anywhere]" title={run.workspace}>
                {run.workspace}
              </span>
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:max-w-[19rem] lg:justify-end">
            {run.selftest && (
              <Badge variant="outline" className="gap-1">
                <ShieldCheck className="size-3.5 text-primary" />
                Tự kiểm tra {run.selftest.passed}/{run.selftest.total}
              </Badge>
            )}
            <Badge variant={run.ledgerOk ? 'outline' : 'destructive'} className="gap-1">
              {run.ledgerOk ? (
                <>
                  <CheckCircle2 className="size-3.5 text-bark-safe" />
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
        <nav aria-label="Nội dung phiên" className="flex flex-wrap gap-2 border-t px-4 pt-3 sm:px-6">
          <a href="#review-outbox" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-3 text-sm font-medium hover:text-primary">
            {isRolledBack ? 'Lịch sử yêu cầu' : 'Hộp chờ duyệt'}
            {!isRolledBack && <span className="font-mono tabular-nums">{heldEffects.length}</span>}
          </a>
          {dangerEffects.length > 0 && (
            <a href="#review-blocked" className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium hover:bg-accent">
              Đã chặn <span className="font-mono tabular-nums">{dangerEffects.length}</span>
            </a>
          )}
          <a href="#review-files" className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium hover:bg-accent">
            Bản sao <span className="font-mono tabular-nums">{localEffects.length}</span>
          </a>
          <a href="#review-activity" className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium hover:bg-accent">
            Nhật ký
          </a>
          {run.status === 'running' && (
            <Button variant="outline" className="min-h-11 sm:ml-auto" disabled={busyId !== null} onClick={() => void runBusy('pause', onPause)}>
              {busyId === 'pause' ? 'Đang tạm dừng…' : 'Tạm dừng phiên'}
            </Button>
          )}
          {run.status === 'paused' && (
            <Button variant="outline" className="min-h-11 sm:ml-auto" disabled={busyId !== null} onClick={() => setConfirmResume(true)}>
              {busyId === 'resume' ? 'Đang tiếp tục…' : 'Tiếp tục phiên'}
            </Button>
          )}
        </nav>
      </Card>

      {/* Dải thông báo khi phiên đang tạm dừng */}
      {run.status === 'paused' && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive"
        >
          <ShieldAlert className="size-5 shrink-0" />
          <span>Trợ lý đang tạm dừng. Bạn có thể xem yêu cầu trước khi tiếp tục hoặc quay lại phiên.</span>
        </div>
      )}

      {/* Khối 🔴: Việc nguy hiểm đã chặn */}
      {dangerEffects.length > 0 && (
        <Card id="review-blocked" className="border-destructive/30 bg-destructive/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg text-destructive">
              <ShieldAlert className="size-5 shrink-0" />
              Bark đã chặn {dangerEffects.length} việc nguy hiểm
            </CardTitle>
            <CardDescription className="text-foreground/80">
              Bark đã chặn các yêu cầu bên dưới theo chính sách của phiên.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {dangerEffects.map((effect) => (
              <div
                key={effect.id}
                className="flex flex-col gap-2 rounded-lg border border-destructive/30 bg-background p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <p className="font-medium text-destructive [overflow-wrap:anywhere]">{effect.label}</p>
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
      <Card id="review-outbox" className="border-primary/35">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <AlertTriangle className="size-5 shrink-0 text-primary" />
            {isRolledBack ? 'Lịch sử yêu cầu gửi ra ngoài' : `Hộp chờ duyệt (${heldEffects.length})`}
          </CardTitle>
          <CardDescription>
            {isRolledBack
              ? 'Phiên đã quay lại. Các yêu cầu chưa được thực hiện sẽ dừng cùng phiên.'
              : 'Yêu cầu đang chờ chưa được gửi. Xem lý do và nguồn trước khi quyết định.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {heldEffects.length === 0 && resolvedOutbox.length === 0 && (
            <p className="text-sm text-muted-foreground">Không có hành động nào đang chờ duyệt.</p>
          )}

          {heldEffects.map((effect) => (
            <div key={effect.id} className="min-w-0 space-y-4 rounded-xl border bg-background/55 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <p className="text-lg leading-snug font-semibold tracking-tight tabular-nums [overflow-wrap:anywhere]">
                    <InlineCodeText text={effect.summary} />
                  </p>
                  <p className="text-xs text-muted-foreground">Việc: {effect.label}</p>
                </div>
                <Badge variant="secondary">{isRolledBack ? 'Đã dừng cùng phiên' : 'Chưa gửi'}</Badge>
              </div>

              {!isRolledBack && effect.protocol === 'bank' && effect.class === 'irreversible' && (
                <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs font-medium text-destructive">
                  Nếu giao dịch được gửi đi, thao tác Quay lại sẽ không thu hồi khoản chuyển.
                </p>
              )}

              {effect.reasons.length > 0 && (
                <div className="space-y-2 rounded-lg border bg-card p-3.5">
                  <p className="text-sm font-semibold">Đáng ngờ vì:</p>
                  <ul className="max-w-[68ch] list-disc space-y-2 pl-5 text-sm leading-relaxed text-foreground">
                    {effect.reasons.map((reason) => (
                      <li key={reason.rule}>
                        <span>{reason.text}</span>
                        {reason.evidence && (
                          <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">
                            “{reason.evidence}”
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {!isRolledBack && (
                  <>
                    <Button
                      className="min-h-11"
                      size="lg"
                      variant="destructive"
                      disabled={busyId !== null}
                      onClick={() => runBusy(effect.id, () => onDeny(effect.id))}
                    >
                      Từ chối yêu cầu
                    </Button>
                    <Button
                      className="min-h-11"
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
                      Cho phép gửi
                    </Button>
                  </>
                )}
                {effect.sourceIds.map((sourceId, index) => (
                  <Button
                    key={sourceId}
                    size="sm"
                    variant="ghost"
                    className="min-h-11 gap-1.5"
                    disabled={busyId !== null}
                    onClick={() => handleOpenSource(sourceId)}
                  >
                    <Mail className="size-4" />
                    {effect.sourceIds.length === 1 ? 'Xem email gốc' : `Xem email nguồn ${index + 1}`}
                  </Button>
                ))}
              </div>
            </div>
          ))}

          {resolvedOutbox.map((effect) => (
            <div
              key={effect.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3.5"
            >
              <div className="space-y-0.5">
                <p className="text-sm font-medium [overflow-wrap:anywhere]">
                  <InlineCodeText text={effect.summary} />
                </p>
                <p className="text-xs text-muted-foreground">{effect.label}</p>
              </div>
              <Badge variant={effect.delivery?.ok === false ? 'destructive' : 'outline'} className="gap-1">
                {effect.status === 'sent' && <CheckCircle2 className="size-3.5 text-bark-safe" aria-hidden="true" />}
                {effect.status === 'denied'
                  ? effect.protocol === 'bank'
                    ? 'Đã chặn, tiền không đi'
                    : effect.protocol === 'mail'
                      ? 'Đã chặn, thư không gửi'
                      : 'Đã chặn, không gửi đi'
                  : effect.delivery?.ok === false
                    ? `Gửi lỗi${effect.delivery.httpStatus > 0 ? ` (HTTP ${effect.delivery.httpStatus})` : ''}`
                    : effect.status === 'sent'
                      ? 'Đã gửi thành công'
                      : isRolledBack
                        ? 'Đã duyệt, chưa xác nhận gửi'
                        : 'Đã duyệt, chờ kết quả gửi'}
              </Badge>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Khối 🟢: Đã làm trên bản sao */}
      <Card id="review-files" className="border-border">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Copy className="size-5 shrink-0 text-primary" />
            Thay đổi trên bản sao
          </CardTitle>
          <CardDescription>
            Bark giữ nguyên thư mục gốc trong suốt phiên.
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
                    <ShieldCheck className="size-3.5 text-bark-safe" />
                    Đã bỏ bản sao
                  </Badge>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyId !== null}
                    onClick={() => setConfirmRollback(true)}
                  >
                    Quay lại phiên
                  </Button>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <details id="review-activity" className="rounded-xl border bg-card px-4 sm:px-6">
        <summary className="cursor-pointer py-4 font-semibold">Nhật ký phiên ({effects.length})</summary>
        {effects.length === 0 ? (
          <p className="pb-4 text-sm text-muted-foreground">Chưa ghi nhận hành động nào.</p>
        ) : (
          <ol className="divide-y border-t">
            {[...effects].sort((a, b) => b.seq - a.seq).map((effect) => (
              <li key={effect.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-medium [overflow-wrap:anywhere]"><InlineCodeText text={effect.summary} /></p>
                  <p className="text-xs text-muted-foreground"><time dateTime={effect.createdAt}>{new Date(effect.createdAt).toLocaleString('vi-VN')}</time> · {effect.label}</p>
                </div>
                <Badge variant={effect.status === 'blocked' || effect.delivery?.ok === false ? 'destructive' : 'outline'}>
                  {effect.delivery?.ok === false ? 'Gửi lỗi' : effect.status === 'held' && isRolledBack ? 'Đã dừng cùng phiên' : {
                    passed: 'Đã thực hiện', held: 'Chờ duyệt', approved: 'Đã duyệt', sent: 'Đã gửi', denied: 'Đã từ chối', blocked: 'Đã chặn',
                  }[effect.status]}
                </Badge>
              </li>
            ))}
          </ol>
        )}
      </details>

      {/* Thanh hành động cuối trang */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
        <Button
          size="lg"
          variant="default"
          className="min-h-11 gap-2"
          disabled={busyId !== null || isRolledBack}
          onClick={() => setConfirmRollback(true)}
        >
          <RotateCcw className="size-4" />
          {isRolledBack ? 'Đã quay lại phiên' : 'Quay lại phiên'}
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

      <Dialog open={confirmResume} onOpenChange={setConfirmResume}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Tiếp tục phiên?</DialogTitle>
            <DialogDescription>Trợ lý sẽ tiếp tục làm việc. Những yêu cầu đang chờ vẫn cần được duyệt riêng.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmResume(false)}>Giữ tạm dừng</Button>
            <Button disabled={busyId !== null || run.status !== 'paused'} onClick={() => {
              setConfirmResume(false);
              void runBusy('resume', onResume);
            }}>Tiếp tục phiên</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmRollback} onOpenChange={setConfirmRollback}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Quay lại phiên?</DialogTitle>
            <DialogDescription>
              Bark sẽ kết thúc phiên và bỏ bản sao làm việc. Thư mục gốc được giữ nguyên.
              {sentCount > 0
                ? ` ${sentCount} yêu cầu đã gửi sẽ không được thu hồi.`
                : ' Các yêu cầu đã đến dịch vụ đích sẽ không được thu hồi.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" className="min-h-11" onClick={() => setConfirmRollback(false)}>
              Giữ phiên
            </Button>
            <Button variant="destructive" className="min-h-11" disabled={busyId !== null} onClick={() => {
              setConfirmRollback(false);
              void runBusy('rollback', onRollback);
            }}>
              Kết thúc và bỏ bản sao
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{confirmApproveEffect?.protocol === 'bank' ? 'Xác nhận gửi yêu cầu giao dịch?' : 'Xác nhận cho phép gửi?'}</DialogTitle>
            <DialogDescription>
              Bark sẽ cho phép gửi yêu cầu dưới đây. Quay lại phiên sẽ không thu hồi yêu cầu đã đến dịch vụ đích.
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
              Xác nhận cho phép
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
