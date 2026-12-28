import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ChatSection } from '../../src/contracts/chat.ts';
import { createLibrary, loadLibrary, MAX_SECTIONS, MAX_TEXT_CHARS } from './retrieve.ts';

const library = loadLibrary(fileURLToPath(new URL('./fixtures/chat-index.json', import.meta.url)));
const ids = (sections: ChatSection[]): string[] => sections.map((s) => `${s.lessonId}#${s.anchor ?? ''}`);

function section(lessonId: string, anchor: string | null, text: string, title = lessonId): ChatSection {
  return {
    lessonId,
    locale: 'en',
    anchor,
    title,
    heading: anchor ?? title,
    aliases: [],
    url: `/en/lessons/${lessonId}/${anchor ? `#${anchor}` : ''}`,
    text,
  };
}

describe('retrieval', () => {
  it('(a) puts the attached lesson first even when the question matches nothing in it', () => {
    const result = library.select({ question: 'ช่วยอธิบายหน่อย', locale: 'th', lessonId: 'transformer' });
    expect(ids(result)).toEqual(['transformer#', 'transformer#overview']);
  });

  it('(a) ranks attached sections ahead of better matches elsewhere', () => {
    const result = library.select({ question: 'softmax weights', locale: 'en', lessonId: 'dot-product' });
    expect(result[0]?.lessonId).toBe('dot-product');
    expect(ids(result)).toContain('attention#overview');
  });

  it.each([
    ['What is ATTN?', 'en', 'attention'],
    ['อธิบาย attention mechanism ให้หน่อย', 'th', 'attention'],
    ['กลไกความสนใจคืออะไร', 'th', 'attention'],
    ['แอตเทนชันทำงานยังไง', 'en', 'attention'],
    ['ดอทโปรดักต์คืออะไร', 'en', 'dot-product'],
    ['how do transformers work', 'th', 'transformer'],
    ['อยากรู้เรื่องผลคูณจุดครับ', 'th', 'dot-product'],
  ] as const)('(b) %s retrieves the named lesson in the page locale', (question, locale, lessonId) => {
    const result = library.select({ question, locale, lessonId: null });
    expect(result.map((s) => s.lessonId)).toContain(lessonId);
    expect(new Set(result.map((s) => s.locale))).toEqual(new Set([locale]));
  });

  it('(b) keeps a named lesson when a large attached lesson would fill every slot', () => {
    const many = Array.from({ length: 10 }, (_, i) => section('big', `part-${i}`, 'x'.repeat(5000)));
    const small = createLibrary({ version: 1, sections: [...many, section('lora', null, 'adapters', 'LoRA')] });
    const result = small.select({ question: 'compare with LoRA', locale: 'en', lessonId: 'big' });
    expect(result.map((s) => s.lessonId)).toContain('lora');
    expect(result.length).toBeLessThanOrEqual(MAX_SECTIONS);
    expect(result.reduce((sum, s) => sum + s.text.length, 0)).toBeLessThanOrEqual(MAX_TEXT_CHARS);
  });

  it.each([
    ['What is the capital of France?', 'en'],
    ['zzqx', 'en'],
    ['วันนี้อากาศดีไหมครับ', 'th'],
  ] as const)('(c) sends nothing for unrelated question %s', (question, locale) => {
    expect(library.select({ question, locale, lessonId: null })).toEqual([]);
  });

  it('(c) does not match a short Thai word inside a longer one', () => {
    const thai = createLibrary({
      version: 1,
      sections: [section('a', null, 'แต่ละตำแหน่งมีน้ำหนักที่พอดีกับข้อมูล')],
    });
    for (const question of ['สูตรทำส้มตำ', 'วันนี้อากาศดีไหมครับ']) {
      expect(thai.select({ question, locale: 'en', lessonId: null })).toEqual([]);
    }
    expect(thai.select({ question: 'ตำแหน่งคืออะไร', locale: 'en', lessonId: null })).toHaveLength(1);
    expect(thai.select({ question: 'น้ำหนักคืออะไร', locale: 'en', lessonId: null })).toHaveLength(1);
  });

  describe('(d) follow-up questions', () => {
    const user = (content: string) => ({ role: 'user' as const, content });
    const assistant = (content: string) => ({ role: 'assistant' as const, content });
    const aboutAttention = [user('What is ATTN?'), assistant('...')];

    it.each([
      ['แล้วมันดียังไง', 'th', 'กลไกความสนใจคืออะไร'],
      ['ขออีกที', 'th', 'แอตเทนชันคืออะไร'],
      ['and why is that?', 'en', 'What is ATTN?'],
      ['tell me more', 'en', 'What is the attention mechanism?'],
    ] as const)('%s takes its topic from the previous user turn', (question, locale, previous) => {
      const query = { question, locale, lessonId: null };
      expect(library.select(query)).toEqual([]);
      const result = library.select({ ...query, history: [user(previous), assistant('...')] });
      expect(result[0]?.lessonId).toBe('attention');
      expect(result).toEqual(library.select({ ...query, question: previous }));
      expect(new Set(result.map((s) => s.locale))).toEqual(new Set([locale]));
    });

    it.each([
      ['and why is that?', [user('What is the capital of France?'), assistant('Paris.')]],
      ['สูตรทำส้มตำ', [user('วันนี้อากาศดีไหมครับ'), assistant('...')]],
      ['and why is that?', [...aboutAttention, user('What is the capital of France?'), assistant('Paris.')]],
      ['tell me more', [user('zzqx'), assistant('Attention is a mechanism.')]],
      ['tell me more', [assistant('Attention is a mechanism.')]],
    ])('sends nothing for %s when the previous user turn does not help (case %#)', (question, history) => {
      expect(library.select({ question, locale: 'en', lessonId: null, history })).toEqual([]);
    });

    it.each(['ผลคูณจุดคืออะไร', 'แล้วข้อจำกัดล่ะ'])('%s retrieves on its own, so history changes nothing', (question) => {
      const query = { question, locale: 'th' as const, lessonId: null };
      expect(library.select(query)).not.toEqual([]);
      expect(library.select({ ...query, history: aboutAttention })).toEqual(library.select(query));
    });

    it('leaves an attached lesson unchanged', () => {
      const query = { question: 'and why is that?', locale: 'en' as const, lessonId: 'transformer' };
      expect(library.select({ ...query, history: aboutAttention })).toEqual(library.select(query));
    });
  });

  it('matches Thai body text and returns the other-locale hit in the page locale', () => {
    expect(ids(library.select({ question: 'ถ่วงน้ำหนัก', locale: 'en', lessonId: null }))).toContain(
      'attention#weighted-sum',
    );
    const english = library.select({ question: 'quadratically', locale: 'th', lessonId: null });
    expect(ids(english)).toEqual(['attention#limits']);
    expect(english[0]?.url).toBe('/th/lessons/attention/#limits');
  });

  it('caps both the section count and the total text', () => {
    const sections = Array.from({ length: 9 }, (_, i) => section(`l${i}`, null, `gradient ${'y'.repeat(3000)}`));
    const result = createLibrary({ version: 1, sections }).select({ question: 'gradient', locale: 'en', lessonId: null });
    expect(result.length).toBeLessThanOrEqual(MAX_SECTIONS);
    expect(result.reduce((sum, s) => sum + s.text.length, 0)).toBeLessThanOrEqual(MAX_TEXT_CHARS);
  });

  it('does not cut a surrogate pair when truncating', () => {
    // An odd offset puts the 8000-character cut in the middle of a two-unit character.
    const long = createLibrary({ version: 1, sections: [section('a', null, `gradient ${'𝛼'.repeat(5000)}`)] });
    const [result] = long.select({ question: 'gradient', locale: 'en', lessonId: null });
    expect(result?.text.isWellFormed()).toBe(true);
    expect(result?.text.length).toBe(MAX_TEXT_CHARS - 1);
  });

  it('rejects a malformed index at load time', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ml-atlas-index-'));
    const path = join(dir, 'chat-index.json');
    writeFileSync(path, JSON.stringify({ version: 2, sections: [] }));
    expect(() => loadLibrary(path)).toThrow('invalid chat index');
    rmSync(dir, { recursive: true });
  });
});
