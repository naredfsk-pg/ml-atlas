import type { Locale, Track } from '../contracts/core.ts';

export const homePath = (locale: Locale): string => `/${locale}/`;
export const trackPath = (locale: Locale, track: Track): string => `/${locale}/learn/${track}/`;
export const lessonPath = (locale: Locale, slug: string): string => `/${locale}/lessons/${slug}/`;
export const searchPath = (locale: Locale): string => `/${locale}/search/`;
