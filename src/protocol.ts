import type { LookupResult } from './types';

/** 卡片当前展示的状态。 */
export type CardState =
  | { kind: 'loading'; text: string }
  | { kind: 'error'; text: string; message: string }
  | { kind: 'result'; result: LookupResult };

/** 扩展进程 → Webview。 */
export type HostToWebview =
  | { type: 'init'; state: CardState | null; speakers: Record<string, string>; playingUrl: string }
  | { type: 'state'; state: CardState }
  | { type: 'ttsResult'; id: number; ok: true; base64: string; mimeType: string }
  | { type: 'ttsResult'; id: number; ok: false; message: string };

/** Webview → 扩展进程。 */
export type WebviewToHost =
  | { type: 'ready' }
  | { type: 'tts'; id: number; text: string; speaker: string; lang: string }
  | { type: 'copy'; text: string }
  | { type: 'lookup'; text: string }
  | { type: 'saveSpeaker'; lang: string; speaker: string }
  | { type: 'close' };
