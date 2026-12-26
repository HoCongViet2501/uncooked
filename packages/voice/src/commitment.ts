import type { Locale } from "@repo/config";

/**
 * The sentence the user types to sign (ONB-17) and to open an emergency unlock (EMG-01). The
 * contract stores the text it was signed with, so an edit here only affects new contracts.
 * No syllable with two common spellings ("khóa", "khoá"): the comparison is exact.
 */
const SENTENCES: Record<Locale, string> = {
  vi: "Tôi tự ký hợp đồng này. Việc không xong thành nợ, và site giải trí bị chặn cho tới khi trả hết.",
  en: "I sign this contract myself. Unfinished work becomes debt, and entertainment sites stay locked until it is paid.",
};

export const commitmentSentence = (locale: Locale): string => SENTENCES[locale];
