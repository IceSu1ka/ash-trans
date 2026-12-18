import { MAX_TEXT_LENGTH, resolveTargetLanguage } from './languages';
import type { CeEntry, EcEntry, LookupResult } from './types';

const BASE_URL = 'https://translate.volcengine.com';
const REQUEST_TIMEOUT_MS = 10_000;
const LOOKUP_TIMEOUT_MS = 15_000;
const TTS_TIMEOUT_MS = 15_000;
const RETRY_DELAY_MS = 500;

const BROWSER_HEADERS: Record<string, string> = {
  accept: 'application/json, text/plain, */*',
  'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
  'content-type': 'application/json',
  origin: BASE_URL,
  referer: `${BASE_URL}/translate`,
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  'sec-ch-ua': '"Google Chrome";v="143", "Chromium";v="143", "Not A.Brand";v="24"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"Windows"',
  'sec-fetch-dest': 'empty',
  'sec-fetch-mode': 'cors',
  'sec-fetch-site': 'same-origin',
  priority: 'u=1, i',
};

/** 记录接口调用过程，供扩展输出面板展示。 */
export type ApiLogger = (message: string) => void;

const silent: ApiLogger = () => {};

/** 接口调用失败。retryable 为 true 时表示网络异常或服务端 5xx，可重试。 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface BaseResp {
  status_code: number;
  status_message?: string;
}

interface LangDetectResponse {
  language?: string;
}

interface TranslateResponse {
  translation?: string;
  detected_language?: string;
}

interface DictDetailResponse {
  details?: { detail?: string }[];
}

interface DictDetailPayload {
  errorCode?: string;
  result?: Record<string, unknown>[];
}

interface TtsResponse {
  audio?: { data?: string };
}

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * VS Code 会把全局 fetch 替换为带代理处理的版本，并保留原始实现。
 * 该代理层在部分环境下会挂起请求且不响应中止信号，因此默认直连；
 * 直连失败时再回落到 VS Code 的 fetch 以支持需要代理的网络。
 */
let preferVsCodeNetwork = false;

function getDirectFetch(): FetchFn | undefined {
  const host = globalThis as typeof globalThis & { __vscodeOriginalFetch?: FetchFn };
  return typeof host.__vscodeOriginalFetch === 'function' ? host.__vscodeOriginalFetch : undefined;
}

async function sendRequest(path: string, body: unknown, log: ApiLogger): Promise<Response> {
  const url = `${BASE_URL}${path}`;
  const init = (): RequestInit => ({
    method: 'POST',
    headers: BROWSER_HEADERS,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const direct = getDirectFetch();
  if (!direct || preferVsCodeNetwork) {
    return fetch(url, init());
  }

  try {
    return await direct(url, init());
  } catch (error) {
    log(`直连请求失败，改用 VS Code 网络栈：${describeError(error)}`);
    const response = await fetch(url, init());
    preferVsCodeNetwork = true;
    return response;
  }
}

/** 提取底层网络错误信息，便于排查。 */
function describeError(error: unknown): string {
  if (error instanceof Error) {
    const cause = (error as Error & { cause?: unknown }).cause;
    if (cause instanceof Error) {
      const code = (cause as Error & { code?: string }).code;
      return `${error.name}: ${error.message}（${code ? `${code} ` : ''}${cause.message}）`;
    }
    const code = (error as Error & { code?: string }).code;
    return `${error.name}: ${error.message}${code ? `（${code}）` : ''}`;
  }
  return String(error);
}

async function request<T>(path: string, body: unknown, log: ApiLogger): Promise<T> {
  const started = Date.now();
  log(`→ POST ${path}`);
  let res: Response;
  try {
    res = await sendRequest(path, body, log);
  } catch (error) {
    log(`✗ POST ${path} 无响应（${Date.now() - started}ms）：${describeError(error)}`);
    throw new ApiError('网络连接失败，请检查网络后重试', true);
  }

  if (!res.ok) {
    log(`✗ POST ${path} HTTP ${res.status}（${Date.now() - started}ms）`);
    throw res.status >= 500
      ? new ApiError(`服务暂时不可用（HTTP ${res.status}）`, true)
      : new ApiError(`请求失败（HTTP ${res.status}）`, false);
  }

  let json: T & { base_resp?: BaseResp };
  try {
    json = (await res.json()) as T & { base_resp?: BaseResp };
  } catch (error) {
    log(`✗ POST ${path} 响应解析失败（${Date.now() - started}ms）：${describeError(error)}`);
    throw new ApiError('服务返回了无法解析的数据', false);
  }

  const baseResp = json.base_resp;
  if (baseResp && baseResp.status_code !== 0) {
    log(`✗ POST ${path} 业务错误 ${baseResp.status_code}（${Date.now() - started}ms）`);
    throw new ApiError(baseResp.status_message || '翻译服务返回错误', false);
  }
  log(`← HTTP ${res.status} POST ${path}（${Date.now() - started}ms）`);
  return json;
}

/** 网络异常或 5xx 时重试一次，4xx 与业务错误不重试。 */
async function requestWithRetry<T>(path: string, body: unknown, log: ApiLogger): Promise<T> {
  try {
    return await request<T>(path, body, log);
  } catch (error) {
    if (!(error instanceof ApiError) || !error.retryable) throw error;
    log(`↻ 500ms 后重试 POST ${path}`);
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return request<T>(path, body, log);
  }
}

/** 为整个流程设置总时限，避免卡片长时间停在加载状态。 */
function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new ApiError(message, false)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** 检测文本语言，主接口不可用时回落到备用接口。 */
export async function detectLanguage(text: string, log: ApiLogger = silent): Promise<string> {
  try {
    const res = await requestWithRetry<LangDetectResponse>('/web/langdetect/v1/', { text }, log);
    return res.language || 'detect';
  } catch (firstError) {
    log(`语言检测主接口失败，改用备用接口：${describeError(firstError)}`);
    const res = await requestWithRetry<LangDetectResponse>('/crx/langdetect/v1/', { text }, log);
    return res.language || 'detect';
  }
}

/** 整句翻译。 */
async function translateText(
  text: string,
  sourceLang: string,
  targetLang: string,
  log: ApiLogger,
): Promise<string> {
  const res = await requestWithRetry<TranslateResponse>(
    '/crx/translate/v1/',
    {
      text,
      source_language: sourceLang,
      target_language: targetLang,
      enable_user_glossary: false,
      glossary_list: [],
      category: '',
    },
    log,
  );
  return res.translation ?? '';
}

type DictHit =
  | { direction: 'ec'; entry: EcEntry }
  | { direction: 'ce'; entry: CeEntry };

/** 查询词典释义，无词条时返回 null。 */
async function fetchDictEntry(
  word: string,
  sourceLang: string,
  targetLang: string,
  log: ApiLogger,
): Promise<DictHit | null> {
  const res = await requestWithRetry<DictDetailResponse>(
    '/crx/dict/detail/v1/',
    {
      words: [word],
      source: 'youdao',
      target_language: targetLang,
      source_language: sourceLang,
    },
    log,
  );

  const raw = res.details?.[0]?.detail;
  if (!raw) return null;

  let payload: DictDetailPayload;
  try {
    payload = JSON.parse(raw) as DictDetailPayload;
  } catch {
    return null;
  }
  if (payload.errorCode && payload.errorCode !== '0') return null;

  const first = payload.result?.[0];
  if (!first) return null;

  if (first.ec && typeof first.ec === 'object') {
    return { direction: 'ec', entry: first.ec as EcEntry };
  }
  if (first.ce && typeof first.ce === 'object') {
    return { direction: 'ce', entry: first.ce as CeEntry };
  }
  return null;
}

async function performLookup(text: string, preferredLang: string, log: ApiLogger): Promise<LookupResult> {
  const sourceLang = await detectLanguage(text, log);
  const targetLang = resolveTargetLanguage(sourceLang, preferredLang);
  log(`语言方向：${sourceLang} → ${targetLang}`);

  if (targetLang === 'zh' || targetLang === 'en') {
    const hit = await fetchDictEntry(text, sourceLang, targetLang, log);
    if (hit) {
      log(`词典命中：${hit.direction}`);
      const base = { kind: 'word' as const, word: text, sourceLang, targetLang };
      return hit.direction === 'ec'
        ? { ...base, direction: 'ec', entry: hit.entry }
        : { ...base, direction: 'ce', entry: hit.entry };
    }
    log('未命中词典，改为整句翻译');
  }

  const translation = await translateText(text, sourceLang, targetLang, log);
  return { kind: 'sentence', text, sourceLang, targetLang, translation };
}

/**
 * 划词查询：先查词典词条，无词条时回落到整句翻译。
 * @param preferredLang 配置的目标语言
 */
export async function lookup(text: string, preferredLang: string, log: ApiLogger = silent): Promise<LookupResult> {
  const started = Date.now();
  const preview = text.length > 60 ? `${text.slice(0, 60)}…` : text;
  log(`查询 ${JSON.stringify(preview)}（${text.length} 字符，目标语言 ${preferredLang}）`);

  if (text.length > MAX_TEXT_LENGTH) {
    const error = new ApiError(`文本过长，最多支持 ${MAX_TEXT_LENGTH} 个字符`, false);
    log(`✗ ${error.message}`);
    throw error;
  }

  try {
    const result = await withTimeout(
      performLookup(text, preferredLang, log),
      LOOKUP_TIMEOUT_MS,
      '请求超时，请稍后重试',
    );
    const kind = result.kind === 'word' ? (result.direction === 'ec' ? '英汉词典' : '汉英词典') : '整句翻译';
    log(`✓ 查询完成：${kind}（${Date.now() - started}ms）`);
    return result;
  } catch (error) {
    const detail = error instanceof ApiError ? '' : ` ${describeError(error)}`;
    log(`✗ 查询失败（${Date.now() - started}ms）：${errorMessage(error)}${detail}`);
    throw error;
  }
}

export interface TtsAudio {
  base64: string;
  mimeType: string;
}

function sniffAudioMime(base64: string): string {
  const head = Buffer.from(base64.slice(0, 64), 'base64');
  const magic = head.subarray(0, 4).toString('latin1');
  if (magic.startsWith('RIFF')) return 'audio/wav';
  if (magic.startsWith('ID3') || (head[0] === 0xff && ((head[1] ?? 0) & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (magic.startsWith('OggS')) return 'audio/ogg';
  if (magic.startsWith('fLaC')) return 'audio/flac';
  return 'audio/mpeg';
}

async function performSynthesizeSpeech(
  text: string,
  speaker: string,
  lang: string,
  log: ApiLogger,
): Promise<TtsAudio> {
  const res = await requestWithRetry<TtsResponse>(
    '/crx/tts/v1/',
    {
      text: text.slice(0, 500),
      speaker,
      language: lang,
    },
    log,
  );
  const base64 = res.audio?.data;
  if (!base64) {
    throw new ApiError('语音服务未返回音频数据', false);
  }
  return { base64, mimeType: sniffAudioMime(base64) };
}

/** 语音合成，返回音频数据与对应的 MIME 类型。 */
export async function synthesizeSpeech(
  text: string,
  speaker: string,
  lang: string,
  log: ApiLogger = silent,
): Promise<TtsAudio> {
  const started = Date.now();
  log(`语音合成 speaker=${speaker} lang=${lang}（${Math.min(text.length, 500)} 字符）`);
  try {
    const audio = await withTimeout(
      performSynthesizeSpeech(text, speaker, lang, log),
      TTS_TIMEOUT_MS,
      '语音请求超时，请稍后重试',
    );
    log(`✓ 语音合成完成：${audio.mimeType}（${Date.now() - started}ms）`);
    return audio;
  } catch (error) {
    const detail = error instanceof ApiError ? '' : ` ${describeError(error)}`;
    log(`✗ 语音合成失败（${Date.now() - started}ms）：${errorMessage(error)}${detail}`);
    throw error;
  }
}

/** 将任意异常转成可展示的中文提示。 */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return '翻译失败，请稍后重试';
}
