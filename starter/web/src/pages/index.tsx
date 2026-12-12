import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { initReviewToken } from '@/features/review/api';

export default function HomePage() {
  // Chỉ đọc một lần khi vào trang: token có thể đến từ `#t=` hoặc đã lưu trong sessionStorage.
  const [hasToken] = useState(() => initReviewToken() !== null);

  return (
    <div className="mx-auto max-w-2xl py-6">
      <Card>
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <ShieldCheck className="size-6" />
          </div>
          <CardTitle className="text-3xl tracking-tight">Bark</CardTitle>
          <CardDescription className="max-w-lg text-base">
            Bark giám sát trợ lý AI và chặn mọi thao tác nguy hiểm trước khi chúng chạm tới tài khoản và dữ liệu thật của chị.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Button asChild size="lg" className="w-full gap-2 sm:w-auto">
            <Link to="/runs">
              Xem danh sách phiên
              <ArrowRight className="size-4" />
            </Link>
          </Button>

          {!hasToken && (
            <div className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
              <p className="font-medium text-foreground">Chưa có quyền mở phiên duyệt</p>
              <p>
                Hãy mở đường dẫn do Bark cung cấp (có mã{' '}
                <code className="rounded bg-background px-1 py-0.5 font-mono text-xs">#t=...</code>) một lần; mã sẽ
                được lưu cho các lần sau.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
