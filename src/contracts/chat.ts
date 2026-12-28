import type { Locale } from './core.ts';

export interface SnapshotEntry { readonly label: string; readonly value: string } // ตามภาษาหน้า, ค่าที่ปัดแล้วตามจอ
export interface SimulationSnapshot {
  readonly vizId: string;
  readonly stepIndex: number; // 0-based
  readonly stepCount: number;
  readonly stepName: string;
  readonly inputs: readonly SnapshotEntry[];
  readonly values: readonly SnapshotEntry[];
}
export const ASK_STEP_EVENT = 'ml-atlas:ask-step';
declare global { interface WindowEventMap { 'ml-atlas:ask-step': CustomEvent<SimulationSnapshot> } }

export interface ChatIndex { version: 1; sections: ChatSection[] }
export interface ChatSection {
  lessonId: string; locale: Locale;
  anchor: string | null;  // null = เนื้อหาก่อน h2 แรก
  title: string;          // ชื่อบท
  heading: string;        // ชื่อ section (intro ใช้ชื่อบท)
  aliases: string[];
  url: string;            // '/th/lessons/attention/#overview'
  text: string;           // plain text
}

export type ChatStatus =
  | { mode: 'off' }                          // โหมดอ่าน
  | { mode: 'unconfigured' }                 // ไม่มี CHAT_BASE_URL หรือ CHAT_MODEL
  | { mode: 'ready'; external: boolean };
export interface ChatTurn { role: 'user' | 'assistant'; content: string } // content 1..4000
export interface ChatRequest {
  question: string;                    // trim แล้ว 1..2000
  locale: Locale;                      // ภาษาหน้า
  history: ChatTurn[];                 // สูงสุด 8 รายการล่าสุด
  lessonId: string | null;             // null = ไม่แนบ
  snapshot: SimulationSnapshot | null; // vizId/stepName/label ≤100, value ≤50, inputs/values อย่างละ ≤20
}
export interface ChatSource {
  id: string;                          // 'S1', 'S2', ...
  lessonId: string; anchor: string | null;
  title: string; heading: string; url: string; // ฉบับภาษาหน้า
}
export type ChatErrorCode =
  | 'invalid_request' | 'payload_too_large' | 'chat_off' | 'chat_unconfigured'
  | 'upstream_error' | 'upstream_timeout' | 'internal';
export interface ChatErrorBody { error: { code: ChatErrorCode } }
export type ChatStreamEvent =
  | { event: 'delta'; data: { text: string } }
  | { event: 'sources'; data: { sources: ChatSource[] } }
  | { event: 'done'; data: Record<string, never> }
  | { event: 'error'; data: { code: ChatErrorCode } };
