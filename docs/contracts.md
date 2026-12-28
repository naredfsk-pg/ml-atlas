# ML Atlas P1 — Shared Contract

สัญญากลางของ frontend, backend และ QA ทุกชื่อ ค่า และรูปแบบในเอกสารนี้ใช้ตามตัวอักษร ถ้าต้องเปลี่ยนให้แจ้ง Master ก่อน ลำดับความสำคัญคือ `requirements/ml-atlas-requirements.md` > เอกสารนี้ > `requirements/ml-atlas-architecture.md` ข้อที่เขียนว่า **ASSUMPTION** ยังไม่ได้ยืนยันด้วย type หรือการรันจริง ผู้ลงมือต้องตรวจก่อนพึ่งพา

Ownership

| Owner | Paths |
|---|---|
| frontend | `package.json`, lockfile, `astro.config.mjs`, `tsconfig.json`, `src/**`, `public/**`, `.gitignore` |
| backend | `server/**`, `scripts/local.mjs`, `Dockerfile`, `compose.yaml`, `compose.chat.yaml`, `nginx.conf`, `nginx.chat.conf`, `.dockerignore`, `README.md` |
| qa | `tests/**`, `playwright.config.ts` |

โค้ดที่ใช้ร่วมกันอยู่ใน `src/contracts/core.ts` และ `src/contracts/chat.ts` (frontend สร้างเป็นอย่างแรก คัดลอกจาก code block ที่ระบุชื่อไฟล์) `server/**` import ด้วย relative path ลงท้าย `.ts` (type ใช้ `import type`) สองไฟล์นี้ห้าม import อะไรนอกจากกันเอง

```ts
// src/contracts/core.ts
export const LOCALES = ['th', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const TRACKS = ['ml', 'deep-learning', 'llm', 'advanced-llm'] as const; // ลำดับนี้คือลำดับแสดงผล
export type Track = (typeof TRACKS)[number];
export type LocalizedText = Readonly<Record<Locale, string>>;
export const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// NFKC แตกสระ "ำ" ออกเป็นสองตัว จึงต้อง normalize ทั้ง query และข้อความเสมอ
export const normalizeText = (s: string): string =>
  s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
```

---

## 1. ข้อขัดแย้งที่ตัดสินแล้ว

| # | เอกสาร architecture | ใช้ตามนี้ |
|---|---|---|
| 1 | `/lessons/[slug]`, `learn/[track]`, `search.astro` ไม่มี locale | อยู่ใต้ `/{locale}/` ทั้งหมด |
| 2 | `content.config.ts` ตรวจชนิดข้อมูล | schema ของ collection เป็น `z.looseObject({})` การตรวจทั้งหมดอยู่ใน `validate()` เพื่อให้ error มีรูปแบบเดียว |
| 3 | `remark-visualization.ts` ตรวจ ID กับ registry | plugin (`remark-lesson.ts`) แปลง node อย่างเดียว การตรวจ ID อยู่ใน `validate()` เพราะ rendered Markdown ถูก cache |
| 4 | `registry.ts` ไฟล์เดียว | แยก `meta.ts` (ข้อมูลล้วน) กับ `registry.ts` (lazy loader) |
| 5 | remark/rehype plugins ธรรมดา | Astro 7 ต้องใช้ `markdown.processor: unified({...})` |
| 6 | port mapping `127.0.0.1:…` ตายตัว | เพิ่ม `ML_ATLAS_BIND` (default `127.0.0.1`) ตาม requirements §7 |
| 7 | `tests/smoke.spec.ts` | E2E อยู่ `tests/e2e/*.spec.ts`, unit ใช้ `*.test.ts` |
| 8 | ย้ายไฟล์ข้ามโฟลเดอร์ได้ | URL และ relations ไม่เปลี่ยน แต่ต้องแก้ `track` ให้ตรงโฟลเดอร์ |
| 9 | (requirements) "slug ไม่ซ้ำ" | ไม่ซ้ำภายใน locale เดียวกัน th กับ en ใช้ slug ต่างกันหรือเหมือนกันได้ |

## 2. Routes, 404, การสลับภาษา

Astro: `trailingSlash: 'always'`, `build.format: 'directory'`, `output: 'static'`

| URL | Source |
|---|---|
| `/` | `src/pages/index.astro` |
| `/{locale}/` | `src/pages/[locale]/index.astro` |
| `/{locale}/learn/{track}/` | `src/pages/[locale]/learn/[track].astro` (มีครบ 4 track แม้ว่าง) |
| `/{locale}/lessons/{slug}/` | `src/pages/[locale]/lessons/[slug].astro` (เฉพาะ published) |
| `/{locale}/search/?q=` | `src/pages/[locale]/search.astro` |
| `/{locale}/not-found/` | `src/pages/[locale]/not-found.astro` (เป็นหน้า error ของ locale) |
| `/404.html` | `src/pages/404.astro` (ภาษาไทย มีลิงก์ไปทั้ง `/th/` และ `/en/`) |
| `/search-index.json` | `src/pages/search-index.json.ts` |

- `/`: inline script อ่าน `localStorage['ml-atlas:locale']` แล้ว `location.replace('/en/' | '/th/')` (ไม่มีค่า ค่าเสีย หรือ storage ใช้ไม่ได้ = `th`) กรณีปิด JS มี `<noscript><meta http-equiv="refresh" content="0; url=/th/"></noscript>` และมีลิงก์ที่กดได้
- การเสิร์ฟ (Nginx และ `local.mjs` ต้องเหมือนกัน)
  - directory ที่มี `index.html` แต่ URL ไม่มี `/` ท้าย: `301` ด้วย **relative** `Location` และคง query (Nginx ต้องตั้ง `absolute_redirect off;` ไม่เช่นนั้น port 8080 หาย)
  - ไม่พบใต้ `/th/` หรือ `/en/`: status `404` พร้อมเนื้อหา `/{locale}/not-found/`
  - ไม่พบที่อื่น: status `404` พร้อม `/404.html`
  - response ของ `.svg` มี `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox` เพื่อให้ไฟล์แผนภาพรัน script ไม่ได้เมื่อเปิดตรง
- ทุกหน้าตั้ง `<html lang="{locale}">`
- URL ที่มี locale กำหนดภาษาของหน้านั้นเสมอ และ **ไม่** เขียน storage บันทึกเฉพาะตอนผู้ใช้กดตัวเลือก **ไทย** / **English**
- ปลายทางของ language switch เป็น `href` ใน static HTML
  - หน้าบทเรียน: หา counterpart ด้วย lesson `id` แล้วใช้ slug ของ locale นั้น ตอนคลิกให้ต่อ `#anchor` ของ h2/h3 ล่าสุดที่ผู้อ่านเลื่อนผ่าน (ไม่ใช้ `location.hash` เพราะอาจเก่ากว่าตำแหน่งจริง) อยู่เหนือหัวข้อแรก = ไม่ต่อ (**เกณฑ์ "เลื่อนผ่าน"** ใช้ร่วมกันทั้ง TOC, `recent` และ language switch อยู่ที่ `src/client/current-section.ts`: ขอบบนของหัวข้ออยู่เหนือเส้น `scroll-margin-top` + 8px ถ้าเลื่อนสุดหน้าแล้วนับทุกหัวข้อที่เห็นบนจอ หัวข้อของกลุ่ม relations ไม่นับ)
  - หน้า home, track, search: เปลี่ยน prefix แล้วต่อ `location.search` และ `location.hash`
  - หน้า not-found: ไป `/{อีก locale}/`
- ประวัติแชตไม่ข้ามการโหลดหน้าใหม่

## 3. Front matter, relations, draft/published

ไฟล์: `src/content/lessons/{track}/{name}.{locale}.md`
Glob loader **ต้อง** มี `generateId: ({ entry }) => entry.replace(/\.md$/, '')` (ไม่เช่นนั้น `slug` จะทับ entry id และ th/en เขียนทับกัน)

```yaml
---
id: attention          # คงที่ เหมือนกันทั้ง th/en
slug: attention        # ใช้ใน URL
locale: th
title: กลไกความสนใจ
summary: สรุปหนึ่งถึงสองประโยค
track: llm
order: 1
status: published      # draft | published
aliases: [ATTN, แอตเทนชัน]
relations:
  - type: prerequisite # prerequisite | related | application
    target: dot-product # lesson id ไม่ใช่ slug
    reason: ต้องเข้าใจผลคูณจุดเพื่อคำนวณ score
---
```

```ts
// src/lessons/schema.ts  (import { z } from 'zod')
const text = z.string().trim().min(1);
export const relationSchema = z.strictObject({
  type: z.enum(['prerequisite', 'related', 'application']),
  target: z.string().regex(KEBAB),
  reason: text.max(300),
});
export const frontMatterSchema = z.strictObject({
  id: z.string().regex(KEBAB),
  slug: z.string().regex(KEBAB),
  locale: z.enum(LOCALES),
  title: text.max(120),
  summary: text.max(300),
  track: z.enum(TRACKS),
  order: z.number().int().nonnegative(),
  status: z.enum(['draft', 'published']),
  aliases: z.array(text.max(80)).default([]),
  relations: z.array(relationSchema).default([]),
});
export type FrontMatter = z.infer<typeof frontMatterSchema>;
export type Relation = z.infer<typeof relationSchema>;
```

**Draft/published**
- **บทถัดไป**: ท้ายบทแสดง `next-lesson` เป็นบท published ถัดไปตาม `order` ใน track เดียวกัน ถ้าไม่มีให้แสดง `track-end` พร้อมลิงก์ไปหน้าแรก
- draft ไม่มี route ไม่อยู่ในสารบัญ search index และ chat index เก็บภาษาเดียวได้
- published คือ `id` ที่มีไฟล์ `th` และ `en` เป็น `published` ทั้งคู่ ถ้ามีฝั่งใดเป็น published แต่อีกฝั่งหายหรือเป็น draft = build error
- published ชี้ไป draft (ด้วย relation หรือลิงก์ใน body) = build error ไม่ซ่อนแบบเงียบ
- ชุด `(type, target)` ของ th และ en ต้องเท่ากัน (ลำดับต่างได้) ไม่เท่า = build error มีแค่ `reason` ที่ต่างตามภาษา
- draft ชี้ draft หรือ published ได้

**การแสดงผลบนบท L** (ข้อความ `reason` มาจากไฟล์ใน locale ของหน้า, เรียงตาม track, `order`, `id`)

| กลุ่ม UI (`data-testid`) | ที่มา |
|---|---|
| ควรรู้ก่อน (`relations-prerequisite`) | `prerequisite` ของ L |
| ต่อยอดได้ (`relations-unlocks`) | บท M ที่มี `prerequisite` → L, ใช้ reason ของ M |
| เกี่ยวข้อง (`relations-related`) | `related` ของ L รวมกับของบทอื่นที่ชี้มา L, ตัดซ้ำโดยใช้ reason ของ L ก่อน |
| นำไปใช้ใน (`relations-application`) | `application` ของ L เท่านั้น |

กลุ่มที่ว่างไม่ render

## 4. Build validation

ทุกอย่างใน section นี้อยู่ใน `src/lessons/validate.ts` เป็น pure function ห้าม import `astro:*`, ห้ามอ่าน disk, เรียกด้วย Vitest ได้ตรง ๆ

```ts
export interface LessonSource {
  filePath: string; // repo-relative: 'src/content/lessons/llm/attention.th.md'
  data: unknown;    // front matter ที่ parse แล้ว ยังไม่ตรวจ
  body: string;     // Markdown ไม่รวม front matter
}
export interface ValidationRegistry {
  visualizations: Readonly<Record<string, VisualizationMeta>>;
  publicFiles: ReadonlySet<string>; // root-relative: '/diagrams/attention-flow.svg'
}
export interface ValidationIssue {
  code: IssueCode;          // union ของ code ในตารางด้านล่าง
  filePath: string;
  id: string | null;        // lesson id หรือ visualization id
  detail: string;
}
export function validate(sources: readonly LessonSource[], registry: ValidationRegistry): ValidationIssue[];
export function formatIssue(issue: ValidationIssue): string;
// `[ml-atlas] ${code} file=${filePath} id=${id ?? '?'}: ${detail}`
```

`src/lessons/catalog.ts` อ่าน collection แล้วเรียก `validate()` ก่อนสร้าง page หรือ index ใด ๆ ถ้ามี issue ให้ throw ครั้งเดียว ทำให้ `astro build` exit 1

```text
[ml-atlas] content validation failed: 2 issue(s)
[ml-atlas] LOCALE_PAIR_INCOMPLETE file=src/content/lessons/llm/attention.th.md id=attention: missing published locale "en"
[ml-atlas] VIZ_UNKNOWN file=src/content/lessons/llm/attention.th.md id=attention: unknown visualization "nope"
```

รายงานทุก issue ในครั้งเดียว เรียงตาม `filePath` แล้ว `code` ไฟล์ที่ front matter ไม่ผ่านจะไม่ร่วมการตรวจข้ามไฟล์ (อาจเกิด issue ต่อเนื่อง เช่น `LOCALE_PAIR_INCOMPLETE`)

Scope: **A** = ทุกไฟล์รวม draft, **P** = เฉพาะ published

| code | Scope | `detail` |
|---|---|---|
| `FRONTMATTER_INVALID` | A | `<field>: <zod message>` (หนึ่ง issue ต่อ field) |
| `PATH_MISMATCH` | A | `<track\|locale> "<frontmatter>" does not match path` |
| `DUPLICATE_ID_LOCALE` | A | `id+locale "<id>+<locale>" also used by <file>` |
| `DUPLICATE_SLUG_LOCALE` | A | `slug+locale "<slug>+<locale>" also used by <file>` |
| `LOCALE_PAIR_INCOMPLETE` | P | `missing published locale "<locale>"` |
| `LOCALE_META_MISMATCH` | P | `<track\|order> differs from <file>` |
| `RELATION_TARGET_MISSING` | A | `relation target "<id>" does not exist` |
| `RELATION_TARGET_DRAFT` | P | `relation target "<id>" is not published` |
| `RELATION_SELF` | A | `relation targets itself` |
| `RELATION_DUPLICATE` | A | `duplicate relation "<type> <target>"` |
| `RELATION_SET_MISMATCH` | P | `relation "<type> <target>" missing in <file>` |
| `PREREQUISITE_CYCLE` | P | `a -> b -> a` (หนึ่ง issue ต่อ cycle) |
| `HEADING_H1` | A | `h1 not allowed in body (body line N)` |
| `ANCHOR_MISSING` | P | `h2/h3 "<text>" needs {#anchor} (body line N)` |
| `ANCHOR_INVALID` | A | `invalid anchor "<value>" (body line N)` (ไม่ตรง `KEBAB` หรือชนกับ id ของระบบ รายการอยู่ที่เดียวใน `src/lessons/markdown.ts`) |
| `ANCHOR_DUPLICATE` | A | `duplicate anchor "<value>" (body line N)` |
| `ANCHOR_SET_MISMATCH` | P | `anchor "<value>" missing in <file>` |
| `VIZ_UNKNOWN` | A | `unknown visualization "<id>"` |
| `VIZ_BAD_DIRECTIVE` | A | `::visualization requires only id="..." (body line N)` |
| `VIZ_DUPLICATE` | A | `visualization "<id>" used more than once` |
| `VIZ_ASSET_MISSING` | registry | `diagram src "<path>" not found in public/` (`file=src/visualizations/meta.ts`, `id`=viz id) |
| `RAW_HTML` | A | `raw HTML not allowed (body line N)` |
| `UNSAFE_URL` | A | `unsafe URL "<url>" (body line N)` |
| `LINK_BROKEN` | P | `broken link "<url>" (body line N)` |

**กติกา URL** (ตรวจ node `link`, `image`, `definition`)
- link: `new URL(url, 'https://ml-atlas.invalid/').protocol` ต้องเป็น `http:`, `https:` หรือ `mailto:` ไม่เช่นนั้น `UNSAFE_URL`
- image: ต้องขึ้นต้น `/` และไม่ใช่ `//` ไม่เช่นนั้น `UNSAFE_URL` (ห้าม asset ภายนอก) แล้วต้องอยู่ใน `publicFiles` ไม่เช่นนั้น `LINK_BROKEN`
- internal link ที่ถูกต้อง: `#anchor` ของไฟล์เดียวกัน, `/{locale}/`, `/{locale}/learn/{track}/`, `/{locale}/search/`, `/{locale}/lessons/{slug}/` ของบท published (ต่อ `#anchor` ที่มีจริงได้) หรือ path ใน `publicFiles` ส่วน relative path (`./x.md`) = `LINK_BROKEN`

QA ห้ามแก้ `src/content` ใน workspace ร่วม: ทดสอบกฎด้วย `validate()` และ input ในหน่วยความจำ สำหรับ AC-05/09/16 ระดับ build ให้คัดลอกโปรเจกต์ไป temp dir (ไม่คัดลอก `.env`, `dist*`, `.cache`; symlink `node_modules`) `astro.config.mjs` ตั้ง `cacheDir: './.cache/astro'` เพื่อไม่ให้ cache ชนกัน (**ASSUMPTION**: build ผ่าน symlink ได้ ถ้าไม่ได้ใช้ `npm ci` ใน temp dir)

## 5. Markdown

Pipeline: `unified({ remarkPlugins: [remarkMath, remarkDirective, remarkLesson], rehypePlugins: [rehypeKatex] })`
`remarkLesson` อยู่ใน `src/lessons/remark-lesson.ts` กติกา anchor และ directive ที่ใช้ร่วมกับ `validate()` ต้องเขียนที่เดียว (`src/lessons/markdown.ts`) และ `validate()` parse body เองด้วย `remark-parse` + `remark-gfm` + `remark-math` + `remark-directive` ไม่พึ่งผล render

- **Anchor**: `## ข้อความ {#self-attention}` ตัด `{#…}` ออกจากข้อความ ตั้ง `data.hProperties.id` ค่าต้องตรง `KEBAB` บท published ต้องมีทุก h2/h3 และชุด anchor ของ h2/h3 ฝั่ง th/en ต้องเท่ากัน ห้าม h1 ส่วน h4+ ใส่หรือไม่ก็ได้ ลิงก์ได้เฉพาะ anchor ที่เขียนเอง TOC, search และ chat index ใช้ h2/h3
- **Visualization**: `::visualization{id="weighted-sum"}` (leaf directive เท่านั้น) แต่ละ id ใช้ได้ครั้งเดียวต่อไฟล์ plugin สร้าง placeholder จาก `meta.ts` ตาม locale ของชื่อไฟล์ (id ไม่รู้จักต้องไม่ทำให้ plugin crash)

```html
<div class="viz" data-testid="viz-weighted-sum" data-viz-id="weighted-sum" data-viz-state="idle">
  <p class="viz-label">…</p><p class="viz-description">…</p>
  <!-- diagram เพิ่ม <img src="…" alt="{label}"> เพื่ออ่านได้เมื่อปิด JS -->
</div>
```

- **Directive อื่นทั้งหมด** (text, container, leaf ชื่ออื่น เช่น `10:30`, `note:abc`): แทนด้วย source ตามตัวอักษร `String(file.value).slice(start.offset, end.offset)` เป็น text node (หรือ paragraph สำหรับ block) และไม่เดินลงไปใน children
- **Raw HTML**: mdast node `html` ใด ๆ รวม `<!-- comment -->` ทำให้ build fail ส่วน code span และ code block ใช้ได้ตามปกติ
- KaTeX คง `trust: false` (default) CSS และฟอนต์ bundle ใน build ห้ามใช้ CDN

## 6. Visualization, simulation, snapshot

```ts
// src/visualizations/meta.ts — import ได้แค่ `import type`, erasable TypeScript เท่านั้น
interface BaseMeta { id: string; label: LocalizedText; description: LocalizedText }
export interface DiagramHotspot {
  id: string; label: LocalizedText; detail: LocalizedText;
  x: number; y: number; width: number; height: number; // % ของกรอบ SVG
}
export type VisualizationMeta =
  | (BaseMeta & { kind: 'diagram'; src: string; hotspots: readonly DiagramHotspot[] })
  | (BaseMeta & { kind: 'simulation' });
export const visualizations: Readonly<Record<string, VisualizationMeta>>;

// src/visualizations/registry.ts — browser only
export interface WidgetProps { meta: VisualizationMeta; locale: Locale }
export function loadWidget(meta: VisualizationMeta): Promise<{ default: ComponentType<WidgetProps> }>;
// diagram ทุกตัว → DiagramViewport, simulation → dynamic import ตาม id

// src/visualizations/simulation.ts
export interface SimulationInput<K extends string> {
  key: K; label: LocalizedText; defaultValue: number; min: number; max: number; step: number;
}
export interface SimulationValue { key: string; label: LocalizedText; value: number } // full precision
export interface SimulationStep { id: string; name: LocalizedText; values: readonly SimulationValue[] } // สะสมถึงขั้นนั้น
export interface SimulationModel<K extends string> {
  inputs: readonly SimulationInput<K>[];
  compute(params: Readonly<Record<K, number>>): readonly SimulationStep[]; // ไม่แตะ DOM หรือ clock
}
export const formatValue = (n: number): string => String(Number(n.toFixed(4)));
```

`mount.ts` mount widget เมื่อเข้าใกล้ viewport (`IntersectionObserver`) `data-viz-state`: `idle` → `ready` | `error` โหลดไม่สำเร็จต้องแสดงข้อความและบทยังอ่านได้ บทที่ไม่มี simulation ต้องไม่โหลด bundle ของ simulation

**Fixture visualizations**

| id | kind | รายละเอียด |
|---|---|---|
| `attention-flow` | diagram | `/diagrams/attention-flow.svg`, hotspot ครบทุกกรอบ: `query`, `key`, `value`, `score`, `softmax`, `sum`, `output` |
| `weighted-sum` | simulation | ดูด้านล่าง |

`weighted-sum` (`src/visualizations/simulations/weighted-sum/model.ts`): input `x1,x2,x3` default `1,2,3` และ `w1,w2,w3` default `0.2,0.3,0.5` ทุกตัว min `-100`, max `100`, step `0.1`

| stepIndex | step id | name th / en | values |
|---|---|---|---|
| 0 | `inputs` | ค่าขาเข้า / Inputs | — |
| 1 | `multiply` | คูณน้ำหนัก / Multiply | `p1,p2,p3` (`pi = wi * xi`) = `0.2, 0.6, 1.5` |
| 2 | `sum` | รวมผล / Sum | `p1,p2,p3`, `output` = `2.3` |

ตัวอย่างตรวจ: ตั้ง `x1=10` ได้ `p1=2`, `output=4.1`

**พฤติกรรม**
- UI เป็น boundary ของ input (`sim-input-{key}` คือ `<input type="number">`): ค่าว่าง ไม่ใช่ตัวเลข หรือเกินช่วง ให้ตั้ง `aria-invalid="true"` และคง params ล่าสุดที่ถูกต้อง
- ข้อความใน `sim-value-{key}` คือผลของ `formatValue` เท่านั้น (label อยู่นอก element)
- เปลี่ยน input: คำนวณใหม่ทั้งหมดและอยู่ step เดิม Reset: ค่า default, step 0, หยุดเล่น
- `sim-play` และ `sim-pause` render ตลอดโดยสลับ `disabled`; `sim-prev` disabled ที่ step แรก, `sim-next` disabled ที่ step สุดท้าย
- Play: ขั้นละ 1000 ms หยุดที่ขั้นสุดท้าย กด play ที่ขั้นสุดท้ายเริ่มจาก 0 reduced motion ตัด transition แต่ยังเล่นและกดทีละขั้นได้
- Diagram: zoom สัมพัทธ์กับพอดีกรอบ `data-zoom` 1 ถึง 4 ทีละ 0.25 และ `data-pan="x,y"` (px) บน `diagram-viewport` คีย์บอร์ดเมื่อ focus viewport: ลูกศร pan, `+`/`-` zoom, `0` reset ปุ่ม reset กลับสู่พอดีกรอบ wheel เปล่าเลื่อนหน้าตามปกติ (zoom ด้วย Ctrl/Cmd+wheel) ลาก pan ได้ และ pinch ในกรอบซูมแผนภาพ ไม่ซูมทั้งหน้า มุมมองขยายบนจอแคบเปิดที่ zoom ซึ่งอ่านป้ายได้ (ป้าย ≥ 14px) ปุ่ม reset ยังกลับไปพอดีกรอบ มุมมองขยายใช้ `<dialog>` `showModal()` ปิดแล้วคืน focus ให้ `diagram-expand` hotspot เป็น `<button>`

**Snapshot และการส่งให้แชต** (type อยู่ใน `src/contracts/chat.ts`)

```ts
export interface SnapshotEntry { readonly label: string; readonly value: string } // ตามภาษาหน้า, ค่าที่ปัดแล้วตามจอ
export interface SimulationSnapshot {
  readonly vizId: string;
  readonly stepIndex: number; // 0-based
  readonly stepCount: number;
  readonly stepName: string;
  readonly inputs: readonly SnapshotEntry[];
  readonly values: readonly SnapshotEntry[];
}
export const ASK_STEP_EVENT = 'ml-atlas:ask-step';
declare global { interface WindowEventMap { 'ml-atlas:ask-step': CustomEvent<SimulationSnapshot> } }
```

- ปุ่ม `sim-ask-step` (**ถามขั้นนี้** / **Ask about this step**) dispatch `new CustomEvent(ASK_STEP_EVENT, { detail })` บน `window` โดย `detail` เป็นสำเนา ณ ตอนกด ไม่หยุดการเล่นและไม่เปลี่ยน state ของ simulation
- แชตรับแล้วเปิดแผง แทนที่ snapshot chip เดิม ไม่ส่งคำถามเอง
- **ปุ่มถูกซ่อนเมื่อแชตใช้ไม่ได้**: ChatPanel ลง listener ก่อน แล้วจึงตั้ง `document.documentElement.dataset.chat = <mode>` และ CSS ซ่อนปุ่มเมื่อ `html:not([data-chat="ready"])`

## 7. Search

`/search-index.json` สร้างจาก catalog เดียวกับหน้าเว็บ (published เท่านั้น) โหลดเมื่อเข้าหน้าค้นหา

```ts
export interface SearchIndex { version: 1; lessons: SearchLesson[] }
export interface SearchLesson {
  id: string; track: Track; order: number;
  locales: Record<Locale, {
    title: string; summary: string; aliases: string[]; url: string;
    headings: { anchor: string; text: string }[]; // h2/h3
  }>;
}
export interface SearchResult {
  lessonId: string; tier: 1 | 2 | 3 | 4 | 5;
  title: string; summary: string; url: string; // ของ locale ปัจจุบันเสมอ
  heading: string | null;                      // tier 4: ข้อความ heading ใน locale ปัจจุบัน
  alias: string | null;                        // alias ที่ทำให้ match; null ถ้า title ตรงดีเท่ากันหรือเป็น tier 4-5
}
// src/search/rank.ts
export function rank(index: SearchIndex, query: string, locale: Locale): SearchResult[];
```

- ทั้ง query และ field ผ่าน `normalizeText` ค้นทุก field ของ **ทั้งสอง locale** ผลแสดงใน locale ปัจจุบัน
- tier: 1 title หรือ alias ตรงทั้งหมด, 2 title หรือ alias ขึ้นต้นด้วย query, 3 title หรือ alias มี query, 4 heading มี query, 5 summary มี query
- ใช้ tier ดีที่สุดของบท เรียง tier, ลำดับใน `TRACKS`, `order`, `id` หนึ่งบทหนึ่งผล
- tier 4: `url` ต่อ `#anchor` ของ heading ที่ match
- substring บนข้อความติดกันจึงรองรับภาษาไทย `// tradeoff: จับคู่ query ทั้งสตริงแบบ linear scan ไม่มีตัดคำหรือ fuzzy; ถ้าบทมากหรือค้นหลายคำไม่พอ ค่อยเพิ่ม tokenized index`
- ผลที่ match ด้วย alias แสดงว่า "ตรงกับ: {alias}" (`search-match`) เข้าหน้าค้นหาโดยไม่มี `q` ให้ focus ช่องค้นหา `search-empty` บอกว่าค้นเฉพาะชื่อ ตัวย่อ หัวข้อ และคำอธิบายสั้น และมีปุ่มถามผู้ช่วยเมื่อแชต `ready`
- query ว่าง: ไม่แสดงผลและไม่แสดง empty state ไม่พบ: แสดง `search-empty`
- หน้าค้นหาอ่าน `?q=` และอัปเดตผลระหว่างพิมพ์ หน้า home มี `<form method="get" action="/{locale}/search/">` ที่ input ชื่อ `q`

## 8. Chat index

`src/pages/chat-index.json.ts` สร้าง endpoint จาก catalog เดียวกัน แล้ว integration ใน `astro.config.mjs` ที่ hook `astro:build:done` **ย้าย** `dist/chat-index.json` ไป `dist-chat/chat-index.json` (ไม่พบไฟล์ = throw) ผลคือ `dist/` ไม่มีไฟล์นี้ และ `GET /chat-index.json` ต้องได้ `404` image ของ `web` คัดลอกเฉพาะ `dist/`, image ของ `chat` คัดลอก `dist-chat/`

```ts
// src/contracts/chat.ts
export interface ChatIndex { version: 1; sections: ChatSection[] }
export interface ChatSection {
  lessonId: string; locale: Locale;
  anchor: string | null;  // null = เนื้อหาก่อน h2 แรก
  title: string;          // ชื่อบท
  heading: string;        // ชื่อ section (intro ใช้ชื่อบท)
  aliases: string[];
  url: string;            // '/th/lessons/attention/#overview'
  text: string;           // plain text
}
```

แบ่งที่ h2/h3 (h4+ รวมใน section แม่) section intro ขึ้นต้นด้วย `summary` `text` รวมตาราง code และ source ของสมการ ไม่รวมเครื่องหมาย Markdown และ `::visualization` เรียงตาม track, order, id, locale, ตำแหน่งในบท

## 9. Chat HTTP API (same-origin)

```ts
// src/contracts/chat.ts
export type ChatStatus =
  | { mode: 'off' }                          // โหมดอ่าน
  | { mode: 'unconfigured' }                 // ไม่มี CHAT_BASE_URL หรือ CHAT_MODEL
  | { mode: 'ready'; external: boolean };
export interface ChatTurn { role: 'user' | 'assistant'; content: string } // content 1..4000
export interface ChatRequest {
  question: string;                    // trim แล้ว 1..2000
  locale: Locale;                      // ภาษาหน้า
  history: ChatTurn[];                 // สูงสุด 8 รายการล่าสุด
  lessonId: string | null;             // null = ไม่แนบ
  snapshot: SimulationSnapshot | null; // vizId/stepName/label ≤100, value ≤50, inputs/values อย่างละ ≤20
}
export interface ChatSource {
  id: string;                          // 'S1', 'S2', ...
  lessonId: string; anchor: string | null;
  title: string; heading: string; url: string; // ฉบับภาษาหน้า
}
export type ChatErrorCode =
  | 'invalid_request' | 'payload_too_large' | 'chat_off' | 'chat_unconfigured'
  | 'upstream_error' | 'upstream_timeout' | 'internal';
export interface ChatErrorBody { error: { code: ChatErrorCode } }
export type ChatStreamEvent =
  | { event: 'delta'; data: { text: string } }
  | { event: 'sources'; data: { sources: ChatSource[] } }
  | { event: 'done'; data: Record<string, never> }
  | { event: 'error'; data: { code: ChatErrorCode } };
```

**`GET /api/chat/status`**: `200`, `application/json`, `Cache-Control: no-store`, body เป็น `ChatStatus`
- โหมดอ่าน: web ตอบ `{"mode":"off"}` เอง และ `POST /api/chat` ตอบ `503 {"error":{"code":"chat_off"}}`
- UI เพิ่ม state ฝั่ง client `unreachable` เมื่อ request ล้มเหลวหรือไม่ใช่ `200` + JSON โหลด status ตอนเปิดหน้าและเมื่อเปิดแผง
- `external` = `false` เฉพาะเมื่อ hostname ของ `CHAT_BASE_URL` เป็น `localhost`, `127.0.0.0/8`, `::1` หรือ `host.docker.internal` นอกนั้น `true` ถ้า `true` UI แสดง `chat-external-notice` status ไม่เปิดเผย URL, model หรือ key
- `CHAT_BASE_URL` ที่ไม่ว่างแต่ไม่ใช่ http(s) URL: service หยุดตั้งแต่ start พร้อม log ชื่อตัวแปร (ไม่ log ค่า)

**Host check** (กัน DNS rebinding): เมื่อ `ML_ATLAS_BIND` เป็น loopback (default) chat service ตอบ `403 invalid_request` ให้ทุก request ที่ hostname ใน `Host` ไม่ใช่ `localhost`, `127.0.0.1`, `[::1]` หรือที่อยู่ loopback ที่ตั้งใน `ML_ATLAS_BIND` ถ้า bind เป็นค่าอื่นไม่ตรวจ proxy ต้องส่ง `Host` เดิมต่อ

**`POST /api/chat`**
- ต้องเป็น `Content-Type: application/json` (กัน cross-site simple request) body สูงสุด **128 KiB** schema แบบ strict (field เกิน = ผิด) `lessonId` ที่ไม่มีใน index = `invalid_request`
- ล้มเหลว **ก่อน** ได้ delta แรกจาก upstream: ตอบ HTTP + `ChatErrorBody` ได้แก่ `400 invalid_request`, `413 payload_too_large`, `503 chat_off|chat_unconfigured`, `502 upstream_error` (ต่อไม่ได้, non-2xx, stream ว่าง), `504 upstream_timeout`, `500 internal`
- สำเร็จ: ส่ง header `200 text/event-stream` (`Cache-Control: no-store`, `X-Accel-Buffering: no`) เมื่อได้ delta แรกเท่านั้น

```text
event: delta
data: {"text":"..."}

event: sources
data: {"sources":[{"id":"S1","lessonId":"attention","anchor":"overview","title":"Attention","heading":"Overview","url":"/en/lessons/attention/#overview"}]}

event: done
data: {}
```

- ลำดับ: `delta`+ → `sources` หนึ่งครั้ง → `done` หรือจบด้วย `error` (ไม่มี `sources`/`done`) upstream ปิดก่อน `data: [DONE]` = `upstream_error`
- **Cancel**: client ใช้ `AbortController` server ตรวจด้วย `reply.raw.on('close')` ขณะ `!reply.raw.writableFinished` (ไม่ใช้ close ของ request) แล้ว abort upstream ทันที ทั้งก่อนและหลังส่ง header (**ASSUMPTION**: พฤติกรรม Fastify 5.12 ยังไม่ได้ตรวจจาก types)
- proxy ตั้ง `proxy_buffering off`, `client_max_body_size 128k`, `proxy_read_timeout` มากกว่า timeout ของ service

**Retrieval และ citation**
- ค้นทั้งสอง locale แล้วแปลงเป็น section ฉบับภาษาหน้าด้วย `(lessonId, anchor)` ตัดซ้ำ สูงสุด 6 sections รวม text ≤ 8000 ตัวอักษร
- การันตี: (a) section ของ `lessonId` ที่แนบเป็นตัวเลือกก่อน (b) คำถามที่มี title หรือ alias ของบทต้องดึงบทนั้นได้ (c) คำถามที่ไม่มีคำซ้อนกับคลังและไม่แนบบท ไม่ส่ง section ใดเลย ยกเว้น (d) ถ้าไม่แนบบทและคำถามล่าสุดค้นไม่พบอะไร ให้ค้นซ้ำด้วยข้อความ `user` ล่าสุดใน `history` รวมกับคำถาม เพื่อให้คำถามต่อเนื่องสั้น ๆ ยังได้บริบทเดิม แนะนำ `Intl.Segmenter('th', { granularity: 'word' })` + `normalizeText` และใส่ `tradeoff:` comment ที่ ranking
- prompt ให้ id `[S1]`… แก่แต่ละ section สั่งให้อ้างด้วยรูปแบบนี้ ตอบภาษาเดียวกับคำถาม (หรือภาษาที่ผู้ใช้สั่ง) และเมื่อคลังไม่ครอบคลุมให้บอกว่าไม่พบและระบุว่าเป็นความรู้ทั่วไป คำถามจริงอยู่ใน user message สุดท้าย
- `sources` มีเฉพาะ id ที่ **ถูกอ้างในคำตอบและถูกส่งให้ model จริง** `sources: []` คือสัญญาณ "ไม่พบในคลัง" UI แสดง `chat-no-sources` (ข้อความ: ไม่มีแหล่งอ้างอิงจากคลัง คำตอบอาจมาจากความรู้ทั่วไป)
- UI แปลง `[S<n>]` ที่อยู่ใน `sources` เป็นลิงก์ และลบ marker อื่นหลังได้ event `sources`
- คำตอบระหว่าง stream แสดงเป็น text เมื่อได้ `done` แล้ว render Markdown + LaTeX เป็น React element (โค้ดเราห้ามใช้ `innerHTML`; `rehype-katex` แปลงผลของ KaTeX เองผ่าน `<template>` ที่ไม่ทำงานได้ เพราะ input คือสมการและ `trust: false`): ย่อหน้า, list, ตัวหนา/เอียง, หัวข้อ (ไม่สร้าง `id`), ตาราง, code, สมการ KaTeX (`trust: false`) raw HTML แสดงเป็นข้อความ, รูปไม่โหลด (แสดง alt), ลิงก์รับเฉพาะ `http(s)` เปิดแท็บใหม่ด้วย `rel="noopener noreferrer"` marker `[S<n>]` ยังเป็นลิงก์ ยกเว้นใน code render ล้มเหลว = แสดงเป็น text โหลด renderer เฉพาะเมื่อมีคำตอบ
- ลิงก์ภายนอกทุกลิงก์แสดง host ต่อท้าย เช่น `ชื่อลิงก์ (example.com)` ยกเว้นเมื่อข้อความเป็น URL นั้นอยู่แล้ว เพื่อไม่ให้ลิงก์ที่ model เขียนดูเหมือนแหล่งอ้างอิงของคลัง
- ข้อความที่ไม่กลายเป็น markup ต้องแสดงตามที่เขียน ห้ามหาย: ลิงก์ที่ไม่ใช่ `http(s)` เช่น `f[i](x)` และ definition ที่ไม่มีลิงก์ใดใช้
- สมการรับทั้ง `$..$`, `$$..$$`, `\(..\)` และ `\[..\]` (อยู่เดี่ยวบนบรรทัด) ไม่แปลงใน code
- เพดานการ render (คำตอบเป็น input ที่ไม่น่าเชื่อถือ และเคยทำให้แท็บล่มด้วยข้อความ 633 ตัว): คำตอบ 10,000 ตัวอักษร, ความลึก Markdown 32, cell ตารางรวม 2,000, ผลลัพธ์ลึก 400 หรือ 30,000 node เกินแล้วแสดงทั้งคำตอบเป็น text ส่วนสูตรที่นิยาม macro หรือยาวเกิน 1,000 ตัว (รวมทุกสูตรเกิน 5,000) แสดงเฉพาะสูตรนั้นเป็น source
- แหล่งอ้างอิงที่ชี้บทอื่นเปิดแท็บใหม่พร้อมข้อความบอก เพื่อไม่ให้บทสนทนาหาย บทเดียวกันเลื่อนในหน้าเดิม

**Privacy**: log ได้เฉพาะ method, path, status, duration, error code ห้าม log prompt, คำตอบ, key, header, หรือ body/error object จาก upstream; error payload มีแค่ `code` ส่งให้ upstream เฉพาะ instruction, section ที่คัด, `history`, `question`, `snapshot` เรียก `POST {CHAT_BASE_URL}/chat/completions` ด้วย `{ model, messages, stream: true }` และ `Authorization: Bearer` เฉพาะเมื่อมี key

**พฤติกรรมแผงแชต**
- ปุ่ม `chat-open` (**ถามผู้ช่วย** / **Ask assistant**) อยู่ทุกหน้าในทุก mode ถ้าไม่ `ready` แสดง `chat-status`
- หน้าบทเรียนแนบ lesson chip ให้อัตโนมัติ chip ทั้งสองคงอยู่จนผู้ใช้ถอด, ถูกแทน หรือกด new (new: abort, ล้างประวัติและ snapshot, คืน lesson chip)
- new (ป้าย **ล้างบทสนทนา** / **Clear chat**) ย้อนได้ด้วย `chat-undo-new` จนกว่าจะส่งคำถามใหม่ คืนทั้งข้อความ chip และร่างคำถาม แต่ห้ามทับร่างหรือ snapshot ที่ผู้ใช้ใส่หลังล้าง ป้าย **เลิกทำ** / **Undo** ปุ่ม disabled เมื่อไม่มีอะไรให้ล้าง
- ถอด lesson chip แล้วแสดง `chat-attach-lesson` เพื่อแนบกลับ หลังถอด chip ใด ๆ focus อยู่ที่ `chat-input`
- cancel หรือ error ที่ยังไม่มีคำตอบเลย: เอาคำถามออกจาก log เพราะกลับไปอยู่ใน input แล้ว
- ไม่ `ready`: ซ่อน chip, input, hint และปุ่มส่ง เหลือ `chat-status` กับปุ่มปิด
- แผงแบบด้านข้างต้องไม่ทับคอลัมน์อ่าน และทุก viewport ต้องเลื่อนไปถึง `chat-send`/`chat-stop` ได้ (รวม 844x390)
- header สูงแถวเดียว (ไม่เกิน 61px) ตั้งแต่กว้าง 320px และค้างบนสุดทุกความสูงจอ เพื่อให้สลับภาษาได้โดยไม่เสียตำแหน่งอ่าน
- แผงเป็น modal เต็มจอเมื่อกว้างไม่เกิน 47.99rem หรือสูงไม่เกิน 30rem นอกนั้นเป็นแผงด้านข้าง
- เปิดแผงด้านข้างแล้วต้องยังเข้าถึงสารบัญในบทได้ทุกความกว้าง ถ้าไม่มีที่ให้คอลัมน์สารบัญ ให้ใช้แถบ `toc-toggle` แทน
- cancel หรือ error: คืนคำถามกลับเข้า input, คำตอบบางส่วนคงบนจอ (`data-state="stopped"|"error"`) `history` มีเฉพาะรอบที่ได้ `done` และ client ตัด content ให้ ≤4000 ก่อนส่ง
- Enter ส่ง, Shift+Enter ขึ้นบรรทัด, Esc ปิดและคืน focus ให้ `chat-open` มือถือเต็มจอ
- error ฝั่ง client ที่ไม่มี code จาก server ใช้ `data-code="network"`

## 10. localStorage

| Key | Value |
|---|---|
| `ml-atlas:locale` | `th` หรือ `en` (string ตรง ๆ) |
| `ml-atlas:progress` | `{"version":1,"lastLessonId":"attention","readLessonIds":["dot-product"]}` |

```ts
export interface ProgressV1 {
  version: 1; lastLessonId: string | null; readLessonIds: string[];
  recent?: { lessonId: string; anchor: string | null }[]; // ใหม่สุดก่อน สูงสุด 3 บทไม่ซ้ำ; ข้อมูลเก่าไม่มี field นี้ ยังถือว่าถูกต้อง
}
```

- key ด้วย lesson `id` ใช้ร่วมทุกภาษา เปิดหน้าบทเรียน = ตั้ง `lastLessonId`; `mark-read` เป็น toggle (`aria-pressed`)
- `recent[0].lessonId` เท่ากับ `lastLessonId` เสมอ `anchor` คือ h2/h3 ล่าสุดที่เลื่อนผ่าน อัปเดตระหว่างอ่าน หน้าแรก: `continue-reading` ลิงก์ไปบทล่าสุดต่อด้วย `#anchor` และแสดงชื่อบท › ชื่อหัวข้อตามภาษาหน้า ถ้าบทล่าสุดอ่านจบแล้วและมีบทถัดไปที่ยังไม่จบ ให้เสนอบทถัดไปแทน (ข้ามบทที่จบแล้วไปจนพบบทที่ยังไม่จบ) ถ้าไม่มีบทเหลือในเส้นทาง ไม่ render `continue-reading` บทอื่นใน `recent` แสดงเป็น `recent-lesson` ใต้หัวข้อ **เปิดล่าสุด** / **Recently opened**
- กลับมาที่แท็บบทเรียน (`visibilitychange` เป็น visible) นับเป็นการเปิดบทนั้นอีกครั้ง เพื่อให้ "อ่านต่อ" ชี้บทที่อ่านอยู่ ไม่ใช่บทที่แวะดูในอีกแท็บ
- สถานะอ่านจบทำตามสิ่งที่ปุ่มแสดงตอนกด (ไม่ toggle จากค่าใน storage) และทุกแท็บอัปเดตตาม event `storage`
- JSON เสีย, shape ผิด หรือ version ไม่รู้จัก: `console.warn` แล้วถือว่าว่าง เขียนทับในครั้งถัดไป
- storage throw (อ่านหรือเขียน): `console.warn`, ใช้ state ในหน่วยความจำ และหน้าบทเรียนแสดง `storage-warning` เมื่อบันทึกไม่ได้ เว็บต้องอ่านได้ตามปกติ
- id ที่ไม่มีแล้ว: เก็บไว้แต่ไม่แสดง (`continue-reading` ไม่ render)

## 11. Env, ports, scripts, dependencies, local mode, mock

| Env | Default | ใช้โดย |
|---|---|---|
| `ML_ATLAS_PORT` / `ML_ATLAS_BIND` | `8080` / `127.0.0.1` | compose, `local.mjs` |
| `CHAT_BASE_URL` (รวม `/v1`), `CHAT_MODEL` | ว่าง | chat |
| `CHAT_API_KEY` | ว่าง (optional) | chat |
| `CHAT_FIRST_TOKEN_TIMEOUT_MS` | `30000` | chat |
| `CHAT_IDLE_TIMEOUT_MS` | `30000` (ระหว่าง delta) | chat |
| `CHAT_HOST` / `CHAT_PORT` | `127.0.0.1` (container: `0.0.0.0`) / `8787` | chat |
| `CHAT_INDEX_PATH` | `dist-chat/chat-index.json` | chat |
| `MOCK_HOST` / `MOCK_PORT` / `MOCK_MODE` | `127.0.0.1` / `8788` / `success` | mock |

**ค่าสำรองจาก `.env` เดิมของผู้ใช้**: ตัดสินที่เดียวใน `server/chat/config.ts` ถ้า `CHAT_BASE_URL` **ไม่ได้ถูกตั้ง** (undefined ไม่ใช่ค่าว่าง) ให้ใช้ `OMNIROUTE_API_URL` และใช้ `OMNIROUTE_MODEL_NAME`, `OMNIROUTE_API_KEY` แทน `CHAT_MODEL`, `CHAT_API_KEY` ตัวที่ไม่ได้ตั้ง ถ้าตั้ง `CHAT_BASE_URL` แล้ว ห้ามใช้ `OMNIROUTE_*` ใด ๆ เพื่อไม่ส่ง key ไปผู้ให้บริการอื่น `local.mjs --chat` และ `compose.chat.yaml` ส่งตัวแปรทั้งสองชุดให้ `chat` ตามที่ตั้งไว้จริง (Compose ใช้ชื่อตัวแปรโดยไม่ใส่ค่า เพื่อให้ตัวที่ไม่ได้ตั้งยังเป็น undefined)

`CHAT_*` ส่งให้ container `chat` เท่านั้น ห้ามมีใน web image หรือ `dist/`; `.dockerignore` ต้องมี `.env`

`package.json`: `"type": "module"`, `"private": true`, `"engines": { "node": ">=24" }`, pin เวอร์ชันแบบ exact

```json
{
  "scripts": {
    "dev": "astro dev",
    "build": "astro build --force",
    "typecheck": "astro check && tsc --noEmit",
    "test": "vitest run .test.",
    "test:e2e": "playwright test",
    "serve": "node scripts/local.mjs",
    "local": "npm run build && node scripts/local.mjs",
    "chat": "tsx server/chat/index.ts",
    "mock-model": "tsx server/mock-model/index.ts"
  }
}
```

| Section | Packages |
|---|---|
| `dependencies` (runtime ของ chat image) | `fastify` 5.12.10, `zod` 4.6.7, `tsx` 4.23.16 |
| `devDependencies` | `astro` 7.5.3, `@astrojs/markdown-remark` 7.4.0, `@astrojs/check` 0.9.12, `react` 19.3.1, `react-dom` 19.3.1, `@types/react` 19.3.4, `@types/react-dom` 19.3.0, `@types/node` 24.x, `typescript` 6.0.3, `unified` 11.0.5, `remark-parse` 11.0.0, `remark-gfm` 4.0.1, `remark-math` 6.0.0, `remark-directive` 4.0.0, `rehype-katex` 7.0.1, `katex` 0.19.4, `mdast-util-to-string` 4.0.0, `mdast-util-to-hast` 13.2.2, `mdast-util-directive` 3.2.1, `mdast-util-math` 3.0.0, `hast-util-to-jsx-runtime` 2.3.7, `vfile` 6.0.3, `@types/hast` 3.0.5, `@types/mdast` 4.0.4, `vitest` 5.1.2, `@playwright/test` 1.66.1, `@axe-core/playwright` 4.14.1, ฟอนต์ไทย `@fontsource*` 6.0.0 (frontend เลือก) |

- `tsconfig.json`: extends `astro/tsconfigs/strict`, `jsx: react-jsx`, `jsxImportSource: react`, `allowImportingTsExtensions: true`, `noEmit: true`, include ครอบ `src`, `server`, `tests`, `playwright.config.ts`
- `astro.config.mjs` import `remark-lesson.ts` ได้โดยอาศัย type stripping ของ Node 24: ใช้ import ที่ลงท้าย `.ts` และ syntax ที่ erasable (**ASSUMPTION**)
- `.gitignore`: `node_modules`, `dist`, `dist-chat`, `.astro`, `.cache`, `.env`, `test-results`, `playwright-report`

**No-Docker mode** (`scripts/local.mjs`, ใช้ `dist/` ที่ build แล้ว, `http://localhost:8080`, พฤติกรรมตาม §2 และ §9 เหมือน Nginx, port ไม่ว่าง = exit พร้อม error)

| คำสั่ง | ผล |
|---|---|
| `npm run local` | โหมดอ่าน (`mode: off`) ไม่อ่าน `.env` |
| `npm run local -- --chat` | spawn chat service, อ่าน `.env` ถ้ามี โดย process env ชนะเสมอ (รวมค่าว่าง) |
| `npm run local -- --mock` | เหมือน `--chat` + spawn mock, **ไม่อ่าน `.env`**, บังคับ `CHAT_BASE_URL=http://127.0.0.1:$MOCK_PORT/v1`, `CHAT_MODEL=mock`, `CHAT_API_KEY=` |

`npm run serve -- <flags>` เหมือนกันแต่ไม่ build ใหม่ (ใช้รันหลาย mode บนคนละ port โดยตั้ง `ML_ATLAS_PORT`, `CHAT_PORT`, `MOCK_PORT` ให้ไม่ชน) ทดสอบ `unconfigured` ด้วย `--chat` และตั้ง `CHAT_BASE_URL= CHAT_MODEL= CHAT_API_KEY=` ใน process env

**Compose** (backend): อ่าน `docker compose up --build -d`, แชต `docker compose -f compose.yaml -f compose.chat.yaml up --build -d` เปิด host port เฉพาะ `web` (`${ML_ATLAS_BIND:-127.0.0.1}:${ML_ATLAS_PORT:-8080}:80`) มี HTTP healthcheck; mock ในโหมด Compose คือ service `mock-model` ใน `compose.chat.yaml` ใต้ `profiles: [mock]` ใช้ `CHAT_BASE_URL=http://mock-model:8788/v1 CHAT_MODEL=mock … --profile mock`; image ของ `chat` คัดลอก `server/`, `src/contracts/`, `dist-chat/`

**Mock model** (`server/mock-model/index.ts`): `POST /v1/chat/completions` แบบ OpenAI streaming (`data: {"choices":[{"delta":{"content":"…"}}]}` … `data: [DONE]`) เลือก mode ด้วย `MOCK_MODE` หรือ marker `[mock:<mode>]` ใน user message สุดท้าย (marker ชนะ)

| mode | พฤติกรรม |
|---|---|
| `success` | ≥3 delta ห่างกัน ~50 ms; เมื่อ prompt มี section: คำตอบมี `[S1]` และ `[S99]` (id ปลอม) เมื่อไม่มี: ไม่มี marker และขึ้นต้น `Not found in the library.` |
| `slow` | delta แรกหลัง 2000 ms แล้วทุก 500 ms รวม 20 ครั้ง (ทดสอบ cancel; ทดสอบ timeout โดยตั้ง `CHAT_FIRST_TOKEN_TIMEOUT_MS=500`) |
| `fail-before-stream` | HTTP 500 |
| `fail-mid-stream` | ส่ง 2 delta แล้วตัด socket |

`GET /__mock/stats` → `{"requests":n,"aborted":n}` (`aborted` นับเฉพาะกรณี caller ปิดการเชื่อมต่อก่อน mock ส่งจบ ใช้ยืนยันว่า cancel ถึง upstream) `GET /__mock/last-request` → JSON body ล่าสุด (ไม่มี header)

## 12. UI strings และ `data-testid`

- `src/i18n/ui.ts`: `const th = {...} as const; const en: Record<keyof typeof th, string> = {...}` key แบบ `area.name`, แทนค่าด้วย `{name}` ห้าม hardcode ข้อความใน component ครอบคลุม empty state, error ทุก `ChatErrorCode` + `network`, 404, aria-label
- ชื่อ lesson, diagram, simulation มาจาก front matter และ `meta.ts` ไม่ใช่ `ui.ts`
- `data-testid` ไม่ขึ้นกับภาษา ปุ่มทุกปุ่มมี accessible name

| พื้นที่ | testid (attribute) |
|---|---|
| ภาษา | `lang-switch`, `lang-switch-th`, `lang-switch-en` (ปัจจุบันมี `aria-current="true"`) |
| นำทาง | `nav-sidebar`, `nav-toggle`, `track-link` (`data-track`), `track-empty`, `lesson-link` (`data-lesson-id`), `continue-reading`, `recent-lesson`, `next-lesson`, `track-end`, `not-found` |
| ค้นหา | `home-search-input`, `search-input`, `search-results`, `search-result` (`data-lesson-id`), `search-match`, `search-empty` |
| บทเรียน | `lesson-title`, `toc` (หัวข้อปัจจุบันมี `aria-current="location"`), `toc-toggle` (มือถือ/tablet: ค้างใต้ header และแสดงชื่อหัวข้อปัจจุบัน ไม่ค้างเมื่อจอสูงไม่เกิน 30rem; แผงปิดเมื่อ focus ย้ายออก, แตะนอกแผง หรือกด Esc), `mark-read`, `storage-warning`, `relations-*` (§3), `relation-link` (`data-lesson-id`) |
| Diagram (ภายใน `viz-{id}`) | `diagram-viewport`, `diagram-zoom-in`, `diagram-zoom-out`, `diagram-reset`, `diagram-expand`, `diagram-close`, `diagram-hotspot` (`data-hotspot-id`), `diagram-detail` |
| Playback | `sim-prev`, `sim-next`, `sim-play`, `sim-pause`, `sim-reset` |
| Simulation | `sim-step-name`, `sim-step-index` (ข้อความ `1 / 3`), `sim-input-{key}`, `sim-value-{key}` (render เฉพาะค่าที่มีในขั้นนั้น), `sim-ask-step` |
| แชต | `chat-open`, `chat-panel`, `chat-close`, `chat-status` (`data-mode="off\|unconfigured\|ready\|unreachable"`), `chat-external-notice`, `chat-input`, `chat-send`, `chat-stop` (เฉพาะระหว่างรอ), `chat-new`, `chat-undo-new`, `chat-attach-lesson`, `chat-context-lesson`, `chat-context-snapshot`, `chat-context-remove` (อยู่ใน chip), `chat-message` (`data-role`, `data-state="streaming\|done\|stopped\|error"`), `chat-sources`, `chat-source`, `chat-no-sources`, `chat-error` (`data-code`) |

เมื่อเปิด `<dialog>` ปุ่ม diagram ใน dialog ใช้ testid ชุดเดียวกัน ให้ scope ด้วย dialog

### Fixture lessons (frontend สร้าง, QA พึ่งพา)

| id / track / order | th: slug, title, aliases | en: slug, title, aliases | h2/h3 anchors | relations |
|---|---|---|---|---|
| `dot-product` / `ml` / 1 | `dot-product-th`, ผลคูณจุด, `[ดอทโปรดักต์]` | `dot-product`, Dot product, `[inner product]` | `definition`, `example` | — |
| `attention` / `llm` / 1 | `attention`, กลไกความสนใจ, `[ATTN, แอตเทนชัน]` | `attention`, Attention, `[ATTN, attention mechanism]` | `overview`, `weighted-sum`, `limits` | prerequisite `dot-product`; application `transformer` |
| `transformer` / `llm` / 2 | `transformer`, ทรานส์ฟอร์เมอร์, `[]` | `transformer`, Transformer, `[]` | `overview` | prerequisite `attention`; related `dot-product` |
| `lora` / `advanced-llm` / 1 (**draft**, th เท่านั้น) | `lora`, LoRA | — | — | — |

`attention` มีสมการ inline และ block, code block, ตาราง และ visualization ทั้งสองตัว; `deep-learning` และ `advanced-llm` จึงเป็น track ว่าง คำค้นตรวจ: `ATTN` (attention, tier 1), `ผลคูณ` (tier 2), `สนใจ` บน `/en/` (ได้ `/en/lessons/attention/`), `zzqx` (ว่าง)

## 13. Acceptance criteria

| AC | Owner | Section | หมายเหตุ |
|---|---|---|---|
| 01 | backend | 11 | เครื่องนี้ไม่มี Docker: ตรวจจาก container จริงไม่ได้ |
| 02 | frontend + backend | 2, 5 | |
| 03 | frontend | 7, 12 | |
| 04 | frontend | 3, 12 | |
| 05 | frontend (qa ตรวจ) | 4 | |
| 06 | frontend | 6, 12 | |
| 07 | frontend | 6 | |
| 08 | frontend | 6 | |
| 09 | frontend | 3, 4, 7 | |
| 10 | frontend | 10 | |
| 11 | frontend + backend | 8, 9 | |
| 12 | frontend + backend | 6, 9 | |
| 13 | backend + frontend | 9, 11 | ส่วน Compose ตรวจไม่ได้บนเครื่องนี้ ใช้ no-Docker mode |
| 14 | frontend | 2 | |
| 15 | frontend | 7, 10 | |
| 16 | frontend (qa ตรวจ) | 4 | |

**ASSUMPTION อื่น**: root `404.astro` ได้ `dist/404.html`; `[locale]/not-found.astro` ได้ `dist/{locale}/not-found/index.html`; error ที่ throw จาก `getStaticPaths` ทำให้ build exit 1; syntax highlighting ของ Astro ยังทำงานกับ `unified()`; `astro check && tsc --noEmit` ครอบคลุมไฟล์นอก `src`; `vitest run .test.` กรองด้วย substring ของ path
