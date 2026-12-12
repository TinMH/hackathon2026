import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { RequestHandler } from 'express';
import { BARK_FILES } from '@bark/shared';
import { runEgressToken } from '@bark/shared/token';
import { HttpError } from '../lib/http.js';

export type TokenRole = 'cli' | 'ui' | 'egress';

const ROLE_TO_FILE: Record<TokenRole, string> = {
  cli: BARK_FILES.cliToken,
  ui: BARK_FILES.uiToken,
  egress: BARK_FILES.egressToken,
};

const STARTER_ROOT = path.resolve(import.meta.dirname, '../../..');
const tokenCache = new Map<TokenRole, string>();

function tokenFilePath(role: TokenRole): string {
  return path.resolve(STARTER_ROOT, ROLE_TO_FILE[role]);
}

/** Read token for a role from cache or `.bark/<role>-token`, generating one if missing. */
export function getToken(role: TokenRole): string {
  const cached = tokenCache.get(role);
  if (cached) return cached;

  const filePath = tokenFilePath(role);
  if (fs.existsSync(filePath)) {
    const existing = fs.readFileSync(filePath, 'utf8').trim();
    if (existing.length > 0) {
      tokenCache.set(role, existing);
      return existing;
    }
  }

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const generated = crypto.randomBytes(24).toString('hex');
  fs.writeFileSync(filePath, `${generated}\n`, { encoding: 'utf8', mode: 0o600 });
  tokenCache.set(role, generated);
  return generated;
}

function safeEqual(candidate: string, expected: string): boolean {
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Constant-time token comparison against the expected role token. */
export function verifyToken(role: TokenRole, candidate: string | undefined): boolean {
  return !!candidate && safeEqual(candidate, getToken(role));
}

function extractBearerToken(headerValue: string | undefined): string | undefined {
  if (!headerValue) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  return match ? match[1].trim() : undefined;
}

/** Express middleware enforcing Bearer token (and optional `?t=` query token) for a role. */
export function requireToken(role: TokenRole, opts: { allowQuery?: boolean } = {}): RequestHandler {
  return (req, _res, next) => {
    let token = extractBearerToken(req.headers.authorization);
    if (!token && opts.allowQuery && typeof req.query.t === 'string') {
      token = req.query.t.trim();
    }
    if (!verifyToken(role, token)) {
      throw new HttpError(401, 'Unauthorized');
    }
    next();
  };
}

/**
 * Token cho route Egress. Đặt `res.locals.egressRun`:
 * - token phiên `<runId>.<hmac>` (container Egress) → runId đó; route chỉ cho thao tác trên đúng phiên này;
 * - token gốc (tiến trình trên máy chủ: CLI, Egress chạy thử) → undefined, không giới hạn phiên.
 */
export function requireEgress(): RequestHandler {
  return (req, res, next) => {
    const token = extractBearerToken(req.headers.authorization);
    const runId = token?.slice(0, Math.max(0, token.lastIndexOf('.')));
    if (token && runId && safeEqual(token, runEgressToken(getToken('egress'), runId))) {
      res.locals.egressRun = runId;
    } else if (!verifyToken('egress', token)) {
      throw new HttpError(401, 'Unauthorized');
    }
    next();
  };
}

/** Token phiên chỉ được đụng tới đúng phiên của nó (403 nếu khác). */
export function assertEgressRun(scope: unknown, runId: string): void {
  if (typeof scope === 'string' && scope !== runId) throw new HttpError(403, 'Token Egress không thuộc phiên này');
}

// Eagerly create all role tokens at startup so CLI and Egress can read them before any request arrives.
for (const role of ['cli', 'ui', 'egress'] as const) {
  getToken(role);
}
