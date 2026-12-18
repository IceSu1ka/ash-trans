/** 双语例句。 */
export interface SentenceSample {
  sentence: string;
  sentenceBold: string;
  translation: string;
  source?: string;
}

/** 词组搭配。 */
export interface Phrase {
  phrase: string;
  meanings: string[];
}

/** 同近义词。 */
export interface Synonym {
  pos: string;
  trans: string;
  words: string[];
}

/** 英 → 中词条（ec）。 */
export interface EcEntry {
  lang?: string;
  basic: {
    phonetic?: string;
    ukPhonetic?: string;
    usPhonetic?: string;
    ukSpeech?: string;
    usSpeech?: string;
    explains?: { pos?: string; text?: string | null; trans: string }[];
    examType?: string[];
    wordFormats?: { name: string; value: string }[];
  };
  sentenceSample?: SentenceSample[];
  phrases?: Phrase[];
  synonyms?: Synonym[];
}

/** 中 → 英词条（ce）。 */
export interface CeEntry {
  lang?: string;
  basic: {
    explains?: { pos?: string; text: string; trans: string }[];
    phonetics?: { phonetic: string; pronunciation?: string; speech?: string }[];
  };
  sentenceSample?: SentenceSample[];
}

/** 一次划词查询的结果：词典词条或整句译文。 */
export type LookupResult =
  | { kind: 'word'; direction: 'ec'; word: string; sourceLang: string; targetLang: string; entry: EcEntry }
  | { kind: 'word'; direction: 'ce'; word: string; sourceLang: string; targetLang: string; entry: CeEntry }
  | { kind: 'sentence'; text: string; sourceLang: string; targetLang: string; translation: string };
