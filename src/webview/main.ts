import './style.css';
import type { CardState, HostToWebview, WebviewToHost } from '../protocol';
import { SPINNER_ICON, SPEAKER_ICON } from './icons';
import { createUiState, renderCard, type UiState } from './render';

interface VsCodeApi {
  postMessage(message: WebviewToHost): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

const vscode = acquireVsCodeApi();
const app = document.getElementById('app') as HTMLElement;

let cardState: CardState | null = null;
let speakers: Record<string, string> = {};
let ui: UiState = createUiState();
let playingUrl = '';

function post(message: WebviewToHost): void {
  vscode.postMessage(message);
}

/* ------------------------------- 语音播放 ------------------------------- */

interface AudioState {
  key: string;
  status: 'loading' | 'playing';
}

const audio = new Audio();
let audioState: AudioState | null = null;
let audioObjectUrl: string | null = null;
let ttsSeq = 0;

function applyAudioState(): void {
  const current = audioState;
  document.querySelectorAll<HTMLElement>('[data-audio-key]').forEach((button) => {
    const active = current !== null && current.key === button.dataset.audioKey;
    const status = active ? current.status : 'stop';
    button.classList.toggle('loading', status === 'loading');
    button.classList.toggle('playing', status === 'playing');

    const visual = button.querySelector<HTMLElement>('.audio-visual');
    if (!visual || visual.dataset.status === status) return;
    visual.dataset.status = status;
    if (status === 'loading') {
      visual.innerHTML = SPINNER_ICON;
    } else if (status === 'playing') {
      visual.innerHTML = `<img src="${playingUrl}" alt="">`;
    } else {
      visual.innerHTML = SPEAKER_ICON;
    }
  });
}

function stopAudio(): void {
  ttsSeq += 1;
  audio.pause();
  audio.currentTime = 0;
  audio.removeAttribute('src');
  if (audioObjectUrl) {
    URL.revokeObjectURL(audioObjectUrl);
    audioObjectUrl = null;
  }
  audioState = null;
  applyAudioState();
}

function failAudio(message: string): void {
  stopAudio();
  showToast(message);
}

function startSpeak(key: string, text: string, lang: string, speaker: string): void {
  stopAudio();
  audioState = { key, status: 'loading' };
  applyAudioState();
  ttsSeq += 1;
  post({ type: 'tts', id: ttsSeq, text, speaker, lang });
}

function handleTtsResult(message: Extract<HostToWebview, { type: 'ttsResult' }>): void {
  if (message.id !== ttsSeq || !audioState) return;
  if (!message.ok) {
    failAudio(message.message || '语音加载失败');
    return;
  }

  try {
    const binary = atob(message.base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    if (audioObjectUrl) URL.revokeObjectURL(audioObjectUrl);
    audioObjectUrl = URL.createObjectURL(new Blob([bytes], { type: message.mimeType }));
    audio.src = audioObjectUrl;
    audioState = { key: audioState.key, status: 'playing' };
    applyAudioState();
    void audio.play().catch(() => {
      if (audioState?.status === 'playing') failAudio('语音播放失败');
    });
  } catch {
    failAudio('语音播放失败');
  }
}

audio.addEventListener('ended', () => {
  if (audioState?.status === 'playing') {
    audioState = null;
    applyAudioState();
  }
});

audio.addEventListener('error', () => {
  if (audioState?.status === 'playing') failAudio('语音播放失败');
});

/* ------------------------------- 轻提示 ------------------------------- */

let toastTimer: number | undefined;

function showToast(message: string): void {
  let toast = document.querySelector<HTMLElement>('.toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add('visible');
  if (toastTimer !== undefined) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast?.classList.remove('visible'), 2000);
}

/* ------------------------------- 交互 ------------------------------- */

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 渲染失败时展示错误卡片，避免界面停留在加载状态。 */
function renderFallback(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return (
    `<div class="card"><header class="card-header"><div class="word-info">` +
    `<div class="word-info-sentence sentence">Ash-Trans</div></div><div class="word-option">` +
    `<button type="button" class="close-btn" data-action="close" aria-label="关闭" title="关闭">&times;</button>` +
    `</div></header><main class="card-content">` +
    `<div class="error-state">卡片渲染失败：${escapeHtml(message)}</div></main></div>`
  );
}

function render(): void {
  try {
    app.innerHTML = renderCard(cardState, ui, speakers);
  } catch (error) {
    app.innerHTML = renderFallback(error);
  }
  applyAudioState();
}

function closeSelectors(): void {
  document.querySelectorAll<HTMLElement>('.selector.open').forEach((selector) => {
    selector.classList.remove('open');
    selector.querySelector('.current')?.setAttribute('aria-expanded', 'false');
  });
}

function toggleSelector(selector: HTMLElement): void {
  const willOpen = !selector.classList.contains('open');
  closeSelectors();
  if (willOpen) {
    selector.classList.add('open');
    selector.querySelector('.current')?.setAttribute('aria-expanded', 'true');
  }
}

function chooseOption(option: HTMLElement): void {
  const selector = option.closest<HTMLElement>('.selector');
  const lang = selector?.dataset.lang;
  const speaker = option.dataset.value;
  if (!selector || !lang || !speaker) return;

  speakers = { ...speakers, [lang]: speaker };
  post({ type: 'saveSpeaker', lang, speaker });

  const key = selector.dataset.selector ?? '';
  const text = selector.dataset.text ?? '';
  stopAudio();
  render();
  if (key && text) startSpeak(key, text, lang, speaker);
}

function handleSpeakClick(button: HTMLElement): void {
  const { audioKey: key, text, lang, speaker } = button.dataset;
  if (!key || !text || !lang || !speaker) return;
  if (audioState?.key === key) {
    stopAudio();
    return;
  }
  startSpeak(key, text, lang, speaker);
}

function showCopiedFeedback(button: HTMLElement): void {
  button.dataset.tip = '复制成功';
  button.classList.add('show-tip');
  window.setTimeout(() => {
    if (!button.isConnected) return;
    button.dataset.tip = '复制译文';
    button.classList.remove('show-tip');
  }, 1000);
}

app.addEventListener('click', (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;

  const option = target.closest<HTMLElement>('.selector .option');
  if (option) {
    chooseOption(option);
    return;
  }

  const current = target.closest<HTMLElement>('.selector .current');
  if (current) {
    const selector = current.closest<HTMLElement>('.selector');
    if (selector) toggleSelector(selector);
    return;
  }
  if (target.closest('.selector')) return;

  const speak = target.closest<HTMLElement>('[data-audio-key]');
  if (speak) {
    handleSpeakClick(speak);
    return;
  }

  const expand = target.closest<HTMLElement>('[data-expand]');
  if (expand?.dataset.expand) {
    const key = expand.dataset.expand;
    stopAudio();
    ui = { ...ui, expanded: { ...ui.expanded, [key]: !ui.expanded[key] } };
    render();
    return;
  }

  const tab = target.closest<HTMLElement>('[data-tab]');
  if (tab) {
    const index = Number(tab.dataset.tab);
    if (!Number.isNaN(index) && index !== ui.activeTab) {
      stopAudio();
      ui = { ...ui, activeTab: index };
      render();
    }
    return;
  }

  const lookup = target.closest<HTMLElement>('[data-lookup]');
  if (lookup?.dataset.lookup) {
    post({ type: 'lookup', text: lookup.dataset.lookup });
    return;
  }

  const action = target.closest<HTMLElement>('[data-action]');
  if (!action) return;
  if (action.dataset.action === 'close') {
    post({ type: 'close' });
  } else if (action.dataset.action === 'copy') {
    post({ type: 'copy', text: action.dataset.copy ?? '' });
    showCopiedFeedback(action);
  }
});

document.addEventListener('click', (event) => {
  const target = event.target;
  if (target instanceof Element && target.closest('.selector')) return;
  closeSelectors();
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (document.querySelector('.selector.open')) {
    closeSelectors();
    return;
  }
  post({ type: 'close' });
});

/* ------------------------------- 扩展消息 ------------------------------- */

window.addEventListener('message', (event: MessageEvent<HostToWebview>) => {
  const message = event.data;
  if (!message || typeof message !== 'object') return;

  switch (message.type) {
    case 'init':
      playingUrl = message.playingUrl;
      speakers = message.speakers ?? {};
      cardState = message.state;
      ui = createUiState();
      stopAudio();
      render();
      break;
    case 'state':
      cardState = message.state;
      ui = createUiState();
      stopAudio();
      render();
      break;
    case 'ttsResult':
      handleTtsResult(message);
      break;
  }
});

post({ type: 'ready' });
