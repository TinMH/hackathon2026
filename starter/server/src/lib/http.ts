import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function getClientErrorStatus(err: unknown): number | null {
  if (typeof err !== 'object' || err === null) return null;
  const record = err as { status?: unknown; statusCode?: unknown };
  const raw = typeof record.status === 'number' ? record.status : record.statusCode;
  return typeof raw === 'number' && raw >= 400 && raw < 500 ? raw : null;
}

// Express 5 tự bắt lỗi từ async handler, không cần wrapper.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({ error: 'Dữ liệu gửi lên không hợp lệ', issues: err.issues });
    return;
  }
  if (err instanceof HttpError) {
    if (err.status >= 500) console.error(err);
    res.status(err.status).json({ error: err.message });
    return;
  }
  const clientStatus = getClientErrorStatus(err);
  if (clientStatus !== null) {
    const errType = (err as { type?: unknown }).type;
    const message =
      errType === 'entity.parse.failed'
        ? 'Dữ liệu gửi lên không phải JSON hợp lệ'
        : errType === 'entity.too.large'
          ? 'Dữ liệu gửi lên quá lớn'
          : 'Yêu cầu không hợp lệ';
    res.status(clientStatus).json({ error: message });
    return;
  }
  console.error(err);
  res.status(500).json({ error: err instanceof Error ? err.message : 'Internal error' });
};
