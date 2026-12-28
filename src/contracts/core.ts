export const LOCALES = ['th', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const TRACKS = ['ml', 'deep-learning', 'llm', 'advanced-llm'] as const; // ลำดับนี้คือลำดับแสดงผล
export type Track = (typeof TRACKS)[number];
export type LocalizedText = Readonly<Record<Locale, string>>;
export const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// NFKC แตกสระ "ำ" ออกเป็นสองตัว จึงต้อง normalize ทั้ง query และข้อความเสมอ
export const normalizeText = (s: string): string =>
  s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
