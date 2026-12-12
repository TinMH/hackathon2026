// Trang mẫu: đủ 4 trạng thái loading / error / empty / data. Thay bằng tính năng thật khi có đề.
import { useState } from 'react';
import { toast } from 'sonner';
import { api, useApi } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

type Item = { id: number; title: string; done: boolean; created_at: string };

export default function HomePage() {
  const { data: items, error, loading, reload } = useApi<Item[]>('/items');
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await api('/items', { method: 'POST', body: { title } });
      setTitle('');
      toast.success('Đã thêm');
      reload();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function run(fn: () => Promise<unknown>) {
    try { await fn(); reload(); } catch (err) { toast.error((err as Error).message); }
  }

  return (
    <Card className="mx-auto max-w-xl">
      <CardHeader>
        <CardTitle className="text-2xl">Hackathon App</CardTitle>
        <CardDescription>Starter đang chạy. Thay màn hình này bằng tính năng thật.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={add} className="flex gap-2">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Thêm item..." aria-label="Tên item" />
          <Button disabled={saving || !title.trim()}>{saving ? 'Đang lưu...' : 'Thêm'}</Button>
        </form>

        {loading && !items ? (
          <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : error ? (
          <div className="flex items-center justify-between rounded-md bg-destructive/10 p-3 text-sm text-destructive">
            {error}
            <Button size="sm" variant="outline" onClick={reload}>Thử lại</Button>
          </div>
        ) : !items?.length ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Chưa có dữ liệu. Thêm item đầu tiên ở trên.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={item.done}
                  aria-label={`Hoàn thành ${item.title}`}
                  onChange={() => run(() => api(`/items/${item.id}`, { method: 'PATCH', body: { done: !item.done } }))}
                />
                <span className={item.done ? 'flex-1 text-muted-foreground line-through' : 'flex-1'}>{item.title}</span>
                <Button size="sm" variant="ghost" onClick={() => run(() => api(`/items/${item.id}`, { method: 'DELETE' }))}>
                  Xoá
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
