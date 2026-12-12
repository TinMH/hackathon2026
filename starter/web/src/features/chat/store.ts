// Lưu các cuộc trò chuyện trong localStorage (trang chat chạy hoàn toàn trên trình duyệt).
import { useCallback, useEffect, useState } from 'react';
import type { GatewayResult, Vault } from './gateway';
import type { PendingAction } from './actions';

/** Harness lúc gửi: system prompt mô hình nhận (đã che, đã gỡ) và tóm tắt để hiện trong Mặt cắt. */
export type HarnessSnapshot = { system: string; skills: number; mcp: number; removed: number; masked: number };
export type UserMsg = { id: string; role: 'user'; text: string; attachment?: string; gateway: GatewayResult; harness?: HarnessSnapshot; at: number };
/** model: tên model thật đã trả lời; không có nghĩa là chế độ mô phỏng. */
/** Một lượt chạy thật trên project (harness trong Bark). */
export type AgentRunInfo = {
  harness: string;
  workspace: string;
  runId?: string;
  reviewPath?: string;
  changes: string[];
  summary?: string;
  code?: number;
  running: boolean;
};
/** Một lượt chat với Kilo Code thật trên bản sao project. */
export type KiloTurn = {
  sid: string;
  workspace: string;
  steps: { id: string; kind: string; title: string; path?: string; failed?: boolean; command?: string; auto?: boolean; masked?: boolean }[];
  asks: { askId: string; kind: string; title: string; command?: string; description?: string; reasons?: string[]; status: 'pending' | 'allowed' | 'denied' | 'expired' }[];
  changes?: { path: string; kind: 'added' | 'modified' | 'deleted' }[];
  /** Đường dẫn đã áp vào project thật / đã bỏ. */
  applied?: string[];
  discarded?: string[];
  backup?: string | null;
  /** Khóa giả Kilo thấy trong .env bản sao → giá trị thật (chỉ trên máy). */
  masks?: { fake: string; real: string }[];
  running: boolean;
};
export type AssistantMsg = { id: string; role: 'assistant'; raw: string; done: boolean; model?: string; at: number; action?: PendingAction; run?: AgentRunInfo; kilo?: KiloTurn };
export type Msg = UserMsg | AssistantMsg;
export type Conversation = { id: string; title: string; updatedAt: number; messages: Msg[]; vault: Vault; kilo?: { sid: string; workspace: string } };

const KEY = 'bark.chat.v1';

export const uid = () => Math.random().toString(36).slice(2, 10);

function load(): Conversation[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Conversation[];
    // Tin nhắn đang chạy dở khi tải lại trang: coi như đã dừng.
    return list.map((c) => ({ ...c, messages: c.messages.map((m) => (m.role === 'assistant' ? { ...m, done: true } : m)) }));
  } catch {
    return [];
  }
}

export function useConversations() {
  const [list, setList] = useState<Conversation[]>(load);
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
    } catch {
      // hết dung lượng hoặc chế độ riêng tư: bỏ qua, phiên hiện tại vẫn chạy
    }
  }, [list]);

  const update = useCallback((id: string, fn: (c: Conversation) => Conversation) => {
    setList((l) => l.map((c) => (c.id === id ? fn(c) : c)));
  }, []);

  const create = useCallback((title: string): Conversation => {
    const c: Conversation = { id: uid(), title, updatedAt: Date.now(), messages: [], vault: {} };
    setList((l) => [c, ...l]);
    setActiveId(c.id);
    return c;
  }, []);

  const remove = useCallback((id: string) => {
    setList((l) => l.filter((c) => c.id !== id));
    setActiveId((a) => (a === id ? null : a));
  }, []);

  const active = list.find((c) => c.id === activeId) ?? null;
  return { list, active, activeId, setActiveId, update, create, remove };
}
