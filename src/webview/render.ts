import { PHONETIC_VOICES, resolveSpeaker, voiceName, voiceOptions } from '../languages';
import type { CardState } from '../protocol';
import type { LookupResult } from '../types';
import {
  ARROW_DOWN_ICON,
  CHEVRON_ICON,
  COPY_ICON,
  SPEAKER_ICON,
  SPINNER_ICON,
  TRIANGLE_ICON,
} from './icons';

/** 卡片内部的交互状态，不回传到扩展进程。 */
export interface UiState {
  expanded: Record<string, boolean>;
  activeTab: number;
}

export function createUiState(): UiState {
  return { expanded: {}, activeTab: 0 };
}

const TEXT = {
  pronunciation: '点击发音',
  clickCopy: '复制译文',
  copied: '复制成功',
  dicResult: '英汉词典释义',
  transResult: '译文结果',
  uk: '英',
  us: '美',
  noMeaning: '无释义',
  noSentences: '暂无双语例句',
  expand: '展开全部',
  collapse: '收起',
  sentences: '双语例句',
  phrases: '词组搭配',
  synonyms: '同近义词',
  wordFormats: '变形词',
} as const;

/** 接口返回的数据结构可能不完整，渲染前统一归一化。 */
function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function asText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function esc(value: unknown): string {
  return asText(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 例句原文：转义后把 `<b>` 标签换成高亮片段。 */
function highlight(text: string): string {
  return esc(text)
    .replace(/&lt;b&gt;/g, '<span class="highlight">')
    .replace(/&lt;\/b&gt;/g, '</span>');
}

interface SpeakButtonOptions {
  key: string;
  text: string;
  lang: string;
  speaker: string;
  className: string;
  ariaLabel: string;
  content?: string;
  tip?: string;
  tipClass?: string;
}

function speakButton(options: SpeakButtonOptions): string {
  const classes = ['audio-btn', options.className, options.tip ? 'tip' : '', options.tipClass ?? '']
    .filter(Boolean)
    .join(' ');
  const tip = options.tip ? ` data-tip="${esc(options.tip)}"` : '';
  return (
    `<button type="button" class="${classes}" data-audio-key="${esc(options.key)}"` +
    ` data-text="${esc(options.text)}" data-lang="${esc(options.lang)}"` +
    ` data-speaker="${esc(options.speaker)}" aria-label="${esc(options.ariaLabel)}"${tip}>` +
    `<span class="audio-visual">${SPEAKER_ICON}</span>${options.content ?? ''}</button>`
  );
}

function renderSelector(id: string, lang: string, speaker: string, text: string): string {
  const options = voiceOptions(lang);
  const items = options
    .map((option) => {
      const selected = option === speaker;
      return (
        `<button type="button" class="option${selected ? ' selected' : ''}" role="option"` +
        ` aria-selected="${selected}" data-value="${esc(option)}">${esc(voiceName(option))}</button>`
      );
    })
    .join('');
  return (
    `<div class="selector tts-selector" data-selector="${esc(id)}" data-lang="${esc(lang)}" data-text="${esc(text)}">` +
    `<button type="button" class="current" aria-haspopup="listbox" aria-expanded="false">` +
    `<span class="selector-label">${esc(voiceName(speaker))}</span>` +
    `<span class="selector-arrow">${CHEVRON_ICON}</span></button>` +
    `<div class="options" role="listbox">${items}</div></div>`
  );
}

function renderTtsBlock(key: string, text: string, lang: string, speakers: Record<string, string>): string {
  if (voiceOptions(lang).length === 0) return '';
  const speaker = resolveSpeaker(speakers, lang);
  const icon = speakButton({
    key,
    text,
    lang,
    speaker,
    className: 'tts-icon',
    ariaLabel: TEXT.pronunciation,
    tip: TEXT.pronunciation,
    tipClass: 'tip-bottom',
  });
  return (
    `<div class="pronunciation tts"><div class="pronounce-container">` +
    `${icon}${renderSelector(key, lang, speaker, text)}</div></div>`
  );
}

/* ------------------------------- 头部 ------------------------------- */

interface HeaderPronunciation {
  html: string;
  /** 是否展示音标（决定单词标题使用大号还是小号样式）。 */
  hasPhonetics: boolean;
}

function renderPill(type: 'uk' | 'us', word: string, symbol: string, lang: string): string {
  const label = type === 'uk' ? TEXT.uk : TEXT.us;
  const speaker = PHONETIC_VOICES[type];
  return speakButton({
    key: `head-${type}`,
    text: word,
    lang,
    speaker,
    className: 'speaker-pill',
    ariaLabel: `${label} [${symbol}]`,
    content: `<span class="speaker-pill-text">${label} [${esc(symbol)}]</span>`,
  });
}

function renderHeaderPronunciation(result: LookupResult, speakers: Record<string, string>): HeaderPronunciation {
  if (result.kind === 'sentence') {
    return {
      html: renderTtsBlock('head', result.text, result.sourceLang, speakers),
      hasPhonetics: false,
    };
  }

  const basic = asRecord(asRecord(result.entry).basic);
  if (result.direction === 'ec') {
    const ukPhonetic = asText(basic.ukPhonetic);
    const usPhonetic = asText(basic.usPhonetic);
    if (ukPhonetic || usPhonetic) {
      const pills = [
        ukPhonetic ? renderPill('uk', result.word, ukPhonetic, result.sourceLang) : '',
        usPhonetic ? renderPill('us', result.word, usPhonetic, result.sourceLang) : '',
      ].join('');
      return { html: `<div class="pronunciation speaker-group">${pills}</div>`, hasPhonetics: true };
    }
    return {
      html: renderTtsBlock('head', result.word, result.sourceLang, speakers),
      hasPhonetics: false,
    };
  }

  return {
    html: renderTtsBlock('head', result.word, result.sourceLang, speakers),
    hasPhonetics: asArray(basic.phonetics).length > 0,
  };
}

function renderHeader(state: CardState, speakers: Record<string, string>): string {
  let text: string;
  let titleClass: string;
  let pronunciation = '';

  if (state.kind === 'result') {
    const result = state.result;
    const header = renderHeaderPronunciation(result, speakers);
    pronunciation = header.html;
    if (result.kind === 'word') {
      text = asText(result.word);
      titleClass = header.hasPhonetics ? 'word-info-text' : 'word-info-sentence sentence';
    } else {
      text = asText(result.text);
      titleClass = 'word-info-sentence sentence';
    }
  } else {
    text = asText(state.text);
    titleClass = 'word-info-sentence sentence';
  }

  return (
    `<header class="card-header">` +
    `<div class="word-info">` +
    `<div class="${titleClass}" title="${esc(text)}">${esc(text)}</div>${pronunciation}` +
    `</div>` +
    `<div class="word-option">` +
    `<button type="button" class="close-btn" data-action="close" aria-label="关闭" title="关闭">&times;</button>` +
    `</div></header>`
  );
}

/* ------------------------------- 词条内容 ------------------------------- */

function sectionTitle(title: string): string {
  return `<div class="divider"></div><div class="section-title">${TRIANGLE_ICON}<span>${esc(title)}</span></div>`;
}

function renderExpandFooter(key: string, expanded: boolean): string {
  return (
    `<button type="button" class="tab-footer" data-expand="${esc(key)}">` +
    `${expanded ? TEXT.collapse : TEXT.expand}` +
    `<span class="arrow${expanded ? ' arrow-up' : ''}">${ARROW_DOWN_ICON}</span></button>`
  );
}

interface ExplainRow {
  pos: string;
  text: string;
  trans: string;
}

function formatExplains(value: unknown): ExplainRow[] {
  return asArray(value).map((item) => {
    const record = asRecord(item);
    return { pos: asText(record.pos), text: asText(record.text), trans: asText(record.trans) };
  });
}

interface WordFormatRow {
  name: string;
  value: string;
}

function formatWordFormats(value: unknown): WordFormatRow[] {
  return asArray(value)
    .map((item) => {
      const record = asRecord(item);
      return { name: asText(record.name), value: asText(record.value) };
    })
    .filter((item) => item.name || item.value);
}

interface SentenceRow {
  sentence: string;
  bold: string;
  translation: string;
}

function formatSentences(value: unknown): SentenceRow[] {
  return asArray(value).map((item) => {
    const record = asRecord(item);
    const sentence = asText(record.sentence);
    return {
      sentence,
      bold: asText(record.sentenceBold) || sentence,
      translation: asText(record.translation),
    };
  });
}

interface PhraseRow {
  phrase: string;
  meaning: string;
}

function formatPhrases(value: unknown): PhraseRow[] {
  return asArray(value)
    .map((item) => {
      const record = asRecord(item);
      const meaning = asArray(record.meanings)
        .map((part) => asText(part))
        .filter(Boolean)
        .join('；');
      return { phrase: asText(record.phrase), meaning };
    })
    .filter((item) => item.phrase);
}

interface SynonymRow {
  pos: string;
  trans: string;
  words: string[];
}

function formatSynonyms(value: unknown): SynonymRow[] {
  return asArray(value)
    .map((item) => {
      const record = asRecord(item);
      return {
        pos: asText(record.pos),
        trans: asText(record.trans),
        words: asArray(record.words)
          .map((word) => asText(word))
          .filter(Boolean),
      };
    })
    .filter((item) => item.words.length > 0);
}

function renderParaphrase(explains: ExplainRow[], examType: string[]): string {
  const rows = explains
    .map(
      (item) =>
        `<div class="exp-container">` +
        `${item.pos ? `<div class="exp-pos">${esc(item.pos)}</div>` : ''}` +
        `<div class="exp-content">${esc(item.trans)}</div></div>`,
    )
    .join('');
  const exams = examType.length
    ? `<div class="cate-container">${examType.map((tag) => `<div class="cate-item">${esc(tag)}</div>`).join('')}</div>`
    : '';
  return `<section class="paraphrase">${rows}${exams}</section>`;
}

function renderWordFormats(formats: WordFormatRow[]): string {
  const items = formats
    .map(
      (item) =>
        `<div class="wf-item"><span class="wf-name">${esc(item.name)}</span> ` +
        `<span class="wf-value">${esc(item.value)}</span></div>`,
    )
    .join('');
  return `${sectionTitle(TEXT.wordFormats)}<div class="wf-container">${items}</div>`;
}

function renderEcSentences(samples: SentenceRow[], lang: string, ui: UiState): string {
  const expanded = Boolean(ui.expanded['sentences']);
  const visible = expanded ? samples.slice(0, 5) : samples.slice(0, 3);
  const items = visible
    .map((sample, index) => {
      const bold = highlight(sample.bold);
      const speaker = speakButton({
        key: `sent:${index}`,
        text: sample.sentence,
        lang,
        speaker: PHONETIC_VOICES.sentence,
        className: 'sentence-speaker',
        ariaLabel: '播放例句',
      });
      return (
        `<div class="example-wrapper">` +
        `<div class="sentence-container">` +
        `<div class="example-item">${index + 1}.<span>${bold}</span></div>${speaker}</div>` +
        `<div class="sentence-container">` +
        `<div class="example-item-target">${esc(sample.translation)}</div></div></div>`
      );
    })
    .join('');
  const footer = samples.length > 3 ? renderExpandFooter('sentences', expanded) : '';
  return `${sectionTitle(TEXT.sentences)}${items}${footer}`;
}

function renderCeSentences(samples: SentenceRow[], explains: ExplainRow[], ui: UiState): string {
  const titles = explains.map((item) => item.text).filter(Boolean);
  const tabs = ['全部', ...titles];
  const active = Math.min(Math.max(ui.activeTab, 0), tabs.length - 1);
  const activeTitle = active > 0 ? titles[active - 1] : undefined;
  const list = activeTitle ? samples.filter((sample) => sample.translation.includes(activeTitle)) : samples;
  const expandKey = `sentences:${active}`;
  const expanded = Boolean(ui.expanded[expandKey]);
  const visible = expanded ? list.slice(0, 5) : list.slice(0, 3);

  const tabButtons = tabs
    .map(
      (title, index) =>
        `<button type="button" role="tab" aria-selected="${index === active}"` +
        ` class="tab${index === active ? ' active' : ''}" data-tab="${index}">${esc(title)}</button>`,
    )
    .join('');

  const items = visible
    .map((sample, index) => {
      const bold = highlight(sample.bold);
      const speaker = speakButton({
        key: `sent:${active}:${index}`,
        text: sample.translation,
        lang: 'en',
        speaker: PHONETIC_VOICES.sentence,
        className: 'sentence-speaker',
        ariaLabel: '播放例句',
      });
      return (
        `<div class="example-wrapper">` +
        `<div class="sentence-container">` +
        `<div class="example-item">${index + 1}.<span>${bold}</span></div></div>` +
        `<div class="sentence-container">` +
        `<div class="example-item-target">${esc(sample.translation)}</div>${speaker}</div></div>`
      );
    })
    .join('');

  const footer = list.length > 3 ? renderExpandFooter(expandKey, expanded) : '';
  const content = list.length === 0 ? `<div class="empty-text">${TEXT.noSentences}</div>` : `${items}${footer}`;

  return (
    `${sectionTitle(TEXT.sentences)}<div class="tabs" role="tablist">${tabButtons}</div>${content}`
  );
}

function renderPhrases(phrases: PhraseRow[], ui: UiState): string {
  const expanded = Boolean(ui.expanded['phrases']);
  const visible = expanded ? phrases : phrases.slice(0, 3);
  const items = visible
    .map(
      (item) =>
        `<div class="phrase-item">` +
        `<button type="button" class="word-link phrase-text" data-lookup="${esc(item.phrase)}">${esc(item.phrase)}</button>` +
        `<span class="phrase-meaning">${esc(item.meaning)}</span></div>`,
    )
    .join('');
  const footer = phrases.length > 3 ? renderExpandFooter('phrases', expanded) : '';
  return `${sectionTitle(TEXT.phrases)}<div class="phrase-list">${items}</div>${footer}`;
}

function renderSynonyms(synonyms: SynonymRow[], ui: UiState): string {
  const expanded = Boolean(ui.expanded['synonyms']);
  const visible = expanded ? synonyms : synonyms.slice(0, 3);
  const items = visible
    .map((item) => {
      const words = item.words
        .map(
          (word, index) =>
            `<button type="button" class="word-link syn-word" data-lookup="${esc(word)}">${esc(word)}</button>` +
            (index < item.words.length - 1 ? '<span class="syn-connect">/</span>' : ''),
        )
        .join('');
      return (
        `<div class="syn-row">` +
        `${item.pos ? `<div class="syn-pos">${esc(item.pos)}</div>` : ''}` +
        `<div class="syn-content">` +
        `<div class="syn-trans">${esc(item.trans)}</div>` +
        `<div class="syn-words">${words}</div></div></div>`
      );
    })
    .join('');
  const footer = synonyms.length > 3 ? renderExpandFooter('synonyms', expanded) : '';
  return `${sectionTitle(TEXT.synonyms)}<div class="synonyms">${items}</div>${footer}`;
}

function renderEc(entry: unknown, lang: string, ui: UiState): string {
  const record = asRecord(entry);
  const basic = asRecord(record.basic);
  const parts: string[] = [];

  const explains = formatExplains(basic.explains);
  const examType = asArray(basic.examType)
    .map((tag) => asText(tag))
    .filter(Boolean);
  if (explains.length > 0 || examType.length > 0) {
    parts.push(renderParaphrase(explains, examType));
  }

  const formats = formatWordFormats(basic.wordFormats);
  if (formats.length > 0) parts.push(renderWordFormats(formats));

  const samples = formatSentences(record.sentenceSample);
  if (samples.length > 0) parts.push(renderEcSentences(samples, lang, ui));

  const phrases = formatPhrases(record.phrases);
  if (phrases.length > 0) parts.push(renderPhrases(phrases, ui));

  const synonyms = formatSynonyms(record.synonyms);
  if (synonyms.length > 0) parts.push(renderSynonyms(synonyms, ui));

  return parts.join('');
}

function renderExplainsZh(explains: ExplainRow[]): string {
  const rows = explains
    .filter((item) => item.text)
    .map(
      (item) =>
        `<p><button type="button" class="word-link dic-word" data-lookup="${esc(item.text)}">${esc(item.text)}</button>` +
        `<span class="dic-interpretation${explains.length >= 2 ? ' truncate' : ''}">${esc(item.trans)}</span></p>`,
    )
    .join('');
  return rows ? `<section class="explains-zh">${rows}</section>` : '';
}

function renderCe(entry: unknown, ui: UiState): string {
  const record = asRecord(entry);
  const basic = asRecord(record.basic);
  const explains = formatExplains(basic.explains);
  const parts: string[] = [];
  const explainsHtml = renderExplainsZh(explains);
  if (explainsHtml) parts.push(explainsHtml);
  if (Array.isArray(record.sentenceSample)) {
    parts.push(renderCeSentences(formatSentences(record.sentenceSample), explains, ui));
  }
  return parts.join('');
}

function renderResult(result: LookupResult, ui: UiState): string {
  if (result.kind === 'sentence') {
    const translation = asText(result.translation);
    return `<div class="text-trans"><div class="simple-translation">${esc(translation || TEXT.noMeaning)}</div></div>`;
  }
  if (result.direction === 'ec') return renderEc(result.entry, asText(result.sourceLang), ui);
  return renderCe(result.entry, ui);
}

/* ------------------------------- 底部 ------------------------------- */

function renderFooter(state: CardState, speakers: Record<string, string>): string {
  if (state.kind !== 'result') return '';
  const result = state.result;

  if (result.kind === 'word') return '';

  const translation = asText(result.translation);
  const display = (translation || TEXT.noMeaning).trim();
  const copy =
    `<button type="button" class="copy-icon tip tip-top" data-action="copy" data-copy="${esc(display)}"` +
    ` data-tip="${TEXT.clickCopy}" aria-label="${TEXT.clickCopy}"><span class="copy-visual">${COPY_ICON}</span></button>`;
  const tts = renderTtsBlock('foot', display, asText(result.targetLang), speakers);
  return (
    `<footer class="card-footer"><div class="trans-footer">` +
    `<div class="bar-left">${copy}${tts}</div>` +
    `<div class="provider">${TEXT.transResult}</div></div></footer>`
  );
}

/** 渲染整张卡片。 */
export function renderCard(state: CardState | null, ui: UiState, speakers: Record<string, string>): string {
  if (!state) {
    return `<div class="card"><div class="loading-state">${SPINNER_ICON}<span>翻译中…</span></div></div>`;
  }

  let content: string;
  if (state.kind === 'loading') {
    content = `<div class="loading-state">${SPINNER_ICON}<span>翻译中…</span></div>`;
  } else if (state.kind === 'error') {
    content = `<div class="error-state">${esc(state.message || '翻译失败，请稍后重试')}</div>`;
  } else {
    content = renderResult(state.result, ui);
  }

  return (
    `<div class="card">${renderHeader(state, speakers)}` +
    `<main class="card-content">${content}</main>${renderFooter(state, speakers)}</div>`
  );
}
