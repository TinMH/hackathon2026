// Gọi API của Bark Control từ CLI (T44). Control chưa chạy thì trả null, không làm hỏng phiên.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { CreateRunBody, Effect, PatchRunBody, Run } from '@bark/shared';
import { BARK_HOME } from './volume.js';

export interface ControlClient {
  baseUrl: string;
  createRun(body: CreateRunBody): Promise<Run | null>;
  patchRun(id: string, body: PatchRunBody): Promise<Run | null>;
  listEffects(id: string): Promise<Effect[] | null>;
  getRun(id: string): Promise<Run | null>;
  uiToken: string | null;
}

async function readToken(name: string): Promise<string | null> {
  try {
    const t = (await readFile(path.join(BARK_HOME, name), 'utf8')).trim();
    return t || null;
  } catch {
    return null;
  }
}

export async function controlClient(): Promise<ControlClient> {
  const baseUrl = (process.env.CONTROL_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3001}`).replace(/\/$/, '');
  const cliToken = await readToken('cli-token');
  const uiToken = await readToken('ui-token');

  async function call<T>(method: string, url: string, token: string | null, body?: unknown): Promise<T | null> {
    if (!token) return null;
    try {
      const res = await fetch(baseUrl + url, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) {
        console.error(`  Control trả ${res.status} cho ${method} ${url}`);
        return null;
      }
      return (await res.json()) as T;
    } catch {
      return null;
    }
  }

  return {
    baseUrl,
    uiToken,
    createRun: (body) => call<Run>('POST', '/api/runs', cliToken, body),
    patchRun: (id, body) => call<Run>('PATCH', `/api/runs/${encodeURIComponent(id)}`, cliToken, body),
    getRun: (id) => call<Run>('GET', `/api/runs/${encodeURIComponent(id)}`, uiToken),
    listEffects: (id) => call<Effect[]>('GET', `/api/runs/${encodeURIComponent(id)}/effects`, uiToken),
  };
}
