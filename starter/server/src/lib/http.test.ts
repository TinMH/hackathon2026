import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import { HttpError, errorHandler } from './http.js';

function createMockRes() {
  let statusCode = 0;
  let body: unknown;
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      body = payload;
      return res;
    },
  };
  return {
    res: res as unknown as Parameters<typeof errorHandler>[2],
    result: () => ({ statusCode, body }),
  };
}

function withMutedConsoleError(fn: () => void): unknown[] {
  const original = console.error;
  const calls: unknown[] = [];
  console.error = (...args: unknown[]) => {
    calls.push(args);
  };
  try {
    fn();
  } finally {
    console.error = original;
  }
  return calls;
}

test('errorHandler trả 400 tiếng Việt khi body không phải JSON hợp lệ', () => {
  const { res, result } = createMockRes();
  const err = Object.assign(new SyntaxError('Unexpected token'), {
    type: 'entity.parse.failed',
    status: 400,
  });

  const logged = withMutedConsoleError(() => {
    errorHandler(err, {} as never, res, () => {});
  });

  assert.equal(logged.length, 0);
  assert.deepEqual(result(), {
    statusCode: 400,
    body: { error: 'Dữ liệu gửi lên không phải JSON hợp lệ' },
  });
});

test('errorHandler trả 413 tiếng Việt khi payload quá lớn', () => {
  const { res, result } = createMockRes();
  const err = Object.assign(new Error('request entity too large'), {
    type: 'entity.too.large',
    status: 413,
  });

  const logged = withMutedConsoleError(() => {
    errorHandler(err, {} as never, res, () => {});
  });

  assert.equal(logged.length, 0);
  assert.deepEqual(result(), {
    statusCode: 413,
    body: { error: 'Dữ liệu gửi lên quá lớn' },
  });
});

test('errorHandler giữ nguyên status và message của HttpError 404', () => {
  const { res, result } = createMockRes();
  const logged = withMutedConsoleError(() => {
    errorHandler(new HttpError(404, 'Không tìm thấy phiên r1'), {} as never, res, () => {});
  });

  assert.equal(logged.length, 0);
  assert.deepEqual(result(), {
    statusCode: 404,
    body: { error: 'Không tìm thấy phiên r1' },
  });
});

test('errorHandler trả 400 cho ZodError', () => {
  const { res, result } = createMockRes();
  const parsed = z.object({ id: z.string() }).safeParse({});
  assert.equal(parsed.success, false);

  const logged = withMutedConsoleError(() => {
    errorHandler(parsed.error, {} as never, res, () => {});
  });

  assert.equal(logged.length, 0);
  const resBody = result().body as { error: string; issues: unknown[] };
  assert.equal(result().statusCode, 400);
  assert.equal(resBody.error, 'Dữ liệu gửi lên không hợp lệ');
  assert.equal(Array.isArray(resBody.issues) && resBody.issues.length > 0, true);
});

test('errorHandler trả 500 và ghi log cho lỗi không xác định', () => {
  const { res, result } = createMockRes();
  const logged = withMutedConsoleError(() => {
    errorHandler(new Error('Boom'), {} as never, res, () => {});
  });

  assert.equal(logged.length, 1);
  assert.deepEqual(result(), {
    statusCode: 500,
    body: { error: 'Boom' },
  });
});
