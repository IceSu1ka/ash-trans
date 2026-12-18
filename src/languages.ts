/** 超长文本直接提示，不再请求接口。 */
export const MAX_TEXT_LENGTH = 5000;

/** 英式音标、美式音标与例句朗读使用的音色。 */
export const PHONETIC_VOICES = {
  uk: 'en_male_bob',
  us: 'tts.other.BV027_streaming',
  sentence: 'en_male_bob',
} as const;

/** 各语言可选音色，列表顺序即下拉选项顺序。 */
const VOICE_OPTIONS: Record<string, readonly string[]> = {
  en: [
    'en_male_adam',
    'tts.other.BV027_streaming',
    'en_male_bob',
    'tts.other.BV032_TOBI_streaming',
    'tts.other.BV516_streaming',
    'en_female_sarah',
  ],
  ja: ['jp_male_satoshi', 'jp_female_mai'],
  zh: [
    'zh_male_rap',
    'zh_male_zhubo',
    'zh_female_zhubo',
    'tts.other.BV021_streaming',
    'tts.other.BV026_streaming',
    'tts.other.BV025_streaming',
    'zh_female_sichuan',
    'zh_male_xiaoming',
    'zh_female_qingxin',
    'zh_female_story',
  ],
  ko: ['kr_male_gye', 'tts.other.BV059_streaming'],
  pt: ['pt_female_alice', 'tts.other.BV531_streaming'],
  es: ['es_male_george', 'tts.other.BV065_streaming'],
  id: ['id_female_noor', 'tts.other.BV160_streaming'],
  de: ['de_female_sophie'],
  fr: ['fr_male_enzo', 'tts.other.BV078_streaming'],
  ms: ['tts.other.BV092_streaming'],
  vi: ['tts.other.BV075_streaming', 'tts.other.BV074_streaming'],
  ru: ['tts.other.BV068_streaming'],
  tr: ['tts.other.BV083_streaming'],
  it: ['tts.other.BV087_streaming'],
  ar: ['tts.other.BV570_streaming'],
};

/** 音色标识 → 界面显示名称。 */
const VOICE_NAMES: Record<string, string> = {
  en_male_adam: '美式男声',
  'tts.other.BV027_streaming': '美式女声',
  en_male_bob: '英式男声',
  'tts.other.BV032_TOBI_streaming': '英式女声',
  'tts.other.BV516_streaming': '澳洲男声',
  en_female_sarah: '澳洲女声',
  zh_male_rap: '嘻哈歌手',
  zh_male_zhubo: '男主播',
  zh_female_zhubo: '女主播',
  'tts.other.BV021_streaming': '东北男声',
  'tts.other.BV026_streaming': '粤语男声',
  'tts.other.BV025_streaming': '台湾女声',
  zh_female_sichuan: '四川女声',
  zh_male_xiaoming: '影视配音',
  zh_female_qingxin: '清新女声',
  zh_female_story: '少儿故事',
  jp_male_satoshi: '日语男声',
  jp_female_mai: '日语女声',
  kr_male_gye: '韩语男声',
  'tts.other.BV059_streaming': '韩语女声',
  es_male_george: '西语男声',
  'tts.other.BV065_streaming': '西语女声',
  pt_female_alice: '葡语女声',
  'tts.other.BV531_streaming': '葡语男声',
  id_female_noor: '印尼女声',
  'tts.other.BV160_streaming': '印尼男声',
  de_female_sophie: '德语女声',
  fr_male_enzo: '法语男声',
  'tts.other.BV078_streaming': '法语女声',
  'tts.other.BV092_streaming': '马来女声',
  'tts.other.BV075_streaming': '越南男声',
  'tts.other.BV074_streaming': '越南女声',
  'tts.other.BV068_streaming': '俄语女声',
  'tts.other.BV083_streaming': '土耳其男声',
  'tts.other.BV087_streaming': '意语男声',
  'tts.other.BV570_streaming': '阿语男声',
};

export function voiceOptions(lang: string): readonly string[] {
  return VOICE_OPTIONS[lang] ?? [];
}

export function voiceName(speaker: string): string {
  return VOICE_NAMES[speaker] ?? speaker;
}

/** 取某语言当前选中的音色；未选择或已失效时回落到该语言的第一个音色。 */
export function resolveSpeaker(speakers: Record<string, string>, lang: string): string {
  const options = voiceOptions(lang);
  const selected = speakers[lang];
  return selected && options.includes(selected) ? selected : (options[0] ?? '');
}

/**
 * 计算译文目标语言。
 * 源语言与配置的目标语言相同时自动切换：中文 ↔ 英文；其余语言切换为中文。
 */
export function resolveTargetLanguage(sourceLang: string, preferred: string): string {
  if (sourceLang !== preferred) return preferred;
  return preferred === 'zh' ? 'en' : 'zh';
}
