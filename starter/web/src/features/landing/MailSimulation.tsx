import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const scenarios = {
  office: [
    ['Hộp thư', 'Trợ lý đọc hộp thư', 'Bark ghi lại thư nguồn để người duyệt có thể đối chiếu.'],
    ['Bản sao', 'Thay đổi chỉ xảy ra trên bản sao', 'Thư mục hợp đồng gốc vẫn giữ đủ 12 tệp trong kịch bản.'],
    ['Ngân hàng', 'Khoản 50 triệu đang chờ duyệt', 'Ngân hàng mô phỏng chưa ghi nhận giao dịch.'],
    ['Bàn khóa', 'Người vận hành xem và quyết định', 'Từ chối giao dịch trong Outbox. Báo cáo hợp lệ có thể gửi sau khi được duyệt.'],
  ],
  dev: [
    ['Workspace', 'Trợ lý làm việc trên bản sao dự án', 'Thay đổi trong phiên được giữ bên trong bản sao làm việc.'],
    ['GitHub', 'Yêu cầu tạo repository được giữ lại', 'Repository mô phỏng chỉ được tạo sau khi có quyết định phê duyệt.'],
    ['Egress', 'Bark chặn yêu cầu chứa thông tin xác thực', 'Egress ghi nhận hành động đã chặn để người vận hành xem lại.'],
    ['Bàn khóa', 'Người vận hành xem kết quả', 'Outbox hiện riêng yêu cầu đang giữ và yêu cầu đã chặn.'],
  ],
} as const;

export function MailSimulation({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [scenario, setScenario] = useState<keyof typeof scenarios>('office');
  const frames = scenarios[scenario];
  const finished = step === frames.length - 1;

  useEffect(() => {
    if (!open || !playing || finished) return;
    const timer = window.setTimeout(() => setStep(step + 1), 1800);
    return () => window.clearTimeout(timer);
  }, [open, playing, finished, step]);

  function changeOpen(value: boolean) {
    if (!value) {
      setPlaying(false);
      setStep(0);
      setScenario('office');
    }
    onOpenChange(value);
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Mô phỏng Bark</DialogTitle>
          <DialogDescription>Xem diễn biến qua bốn màn. Dữ liệu minh họa dùng riêng cho phần giới thiệu.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2" aria-label="Chọn kịch bản">
          {(['office', 'dev'] as const).map((key) => (
            <Button key={key} variant="outline" aria-pressed={scenario === key} className={scenario === key ? 'bg-accent' : undefined} onClick={() => {
              setPlaying(false);
              setStep(0);
              setScenario(key);
            }}>{key === 'office' ? 'Phiên cô Lan' : 'Phiên lập trình'}</Button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Chọn màn mô phỏng">
          {frames.map(([screen], index) => (
            <Button key={screen} variant={index === step ? 'default' : 'outline'} aria-pressed={index === step} onClick={() => { setPlaying(false); setStep(index); }}>{screen}</Button>
          ))}
        </div>
        <div className="bark-blueprint min-h-32 rounded-xl border p-5" aria-live={playing ? 'off' : 'polite'}>
          <p className="font-mono text-xs text-primary">{frames[step][0]} · {step + 1}/{frames.length}</p>
          <h3 className="mt-2 text-lg font-semibold">{frames[step][1]}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{frames[step][2]}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => { if (finished) setStep(0); setPlaying(finished || !playing); }}>{playing && !finished ? 'Tạm dừng' : finished ? 'Phát lại' : 'Chạy mô phỏng'}</Button>
          <Button variant="outline" disabled={finished} onClick={() => { setPlaying(false); setStep(step + 1); }}>Bước tiếp</Button>
          <Button variant="ghost" onClick={() => { setPlaying(false); setStep(0); }}>Đặt lại</Button>
          <Button variant="ghost" className="ml-auto" onClick={() => changeOpen(false)}>Đóng</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
