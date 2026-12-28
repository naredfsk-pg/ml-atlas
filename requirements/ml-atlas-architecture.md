# ML Atlas — Tech Stack & Project Structure

เอกสารประกอบ `ml-atlas-requirements.md` สำหรับสร้างระบบระยะแรกบนเครื่องส่วนตัวผ่าน Docker Compose และเพิ่มบทเรียนกับ simulation ได้ภายหลัง พร้อมโหมดแชตที่เปิดได้ผ่าน Compose override

## Tech stack

| ส่วน | เลือกใช้ | หน้าที่ |
|---|---|---|
| เว็บและ build | Astro แบบ static, TypeScript, npm พร้อม lockfile | สร้าง HTML จากบทเรียนตอน build หน้าอ่านมี URL จริงเป็นรายบท |
| บทเรียน | Astro Content Collections, Markdown, schema จาก Astro | ตรวจ front matter และสร้างสารบัญ ลิงก์ และ URL จาก collection เดียว |
| สมการและโค้ด | `remark-math`, `rehype-katex`, syntax highlighting ของ Astro | เรนเดอร์สมการและโค้ดตอน build รวม CSS และฟอนต์ KaTeX ไว้ใน build |
| ค้นหา | JSON index ที่ Astro สร้างตอน build และ TypeScript ฝั่งเบราว์เซอร์ | ค้นชื่อ ตัวย่อ คำอธิบาย และหัวข้อย่อยภาษาไทยและอังกฤษ |
| Diagram และ simulation | React เฉพาะ widget, SVG, CSS transitions และ `<dialog>` | ควบคุมการเล่น เลือกองค์ประกอบ ซูมและ pan พร้อมโหมดขยาย |
| งานหน้าตา | Astro layouts, CSS Grid และ CSS custom properties | ใช้เลย์เอาต์แบบ technical documentation ด้วยสี เส้นขอบ และตัวอักษรที่ควบคุมจากชุดตัวแปรเดียว |
| สถานะการอ่าน | `localStorage` ผ่านโมดูล TypeScript ขนาดเล็ก | เก็บ ID ของบทล่าสุดและบทที่อ่านจบใน browser origin เดิม |
| แชต | Fastify + TypeScript, native fetch, โมเดลผ่าน OpenAI-compatible Chat Completions endpoint | เรียกโมเดลจาก service `chat` และส่งคำตอบเป็น stream ให้แผงแชต React |
| Deploy | Docker multi-stage, Nginx และ Docker Compose | โหมดอ่านรัน `web` โหมดแชตเพิ่ม `chat` ผ่าน Compose override |
| ตรวจรับ | Vitest สำหรับตรรกะ TypeScript และ Playwright สำหรับ flow สำคัญ | ตรวจผลคำนวณ การตรวจเนื้อหา การค้น และการเปิด URL โดยตรง |

Astro Content Collections และ `getStaticPaths()` ใช้สร้าง URL รายบทได้จากไฟล์ Markdown โดยตรง ตัวประมวลผล Markdown รองรับ remark/rehype plugins ซึ่งใช้ทั้งกับสมการและตำแหน่งแทรก widget เอกสารอ้างอิง [Astro Content Collections](https://docs.astro.build/en/guides/content-collections/) และ [Markdown in Astro](https://docs.astro.build/en/guides/markdown-content/)

## โครงสร้าง repository

```text
ml-atlas/
├── src/
│   ├── content.config.ts
│   ├── content/
│   │   └── lessons/
│   │       ├── ml/
│   │       ├── deep-learning/
│   │       ├── llm/
│   │       └── advanced-llm/
│   ├── pages/
│   │   ├── index.astro
│   │   ├── learn/[track].astro
│   │   ├── lessons/[slug].astro
│   │   ├── search.astro
│   │   ├── search-index.json.ts
│   │   └── 404.astro
│   ├── layouts/
│   │   └── LessonLayout.astro
│   ├── components/
│   │   ├── LessonSidebar.astro
│   │   ├── LessonToc.astro
│   │   └── RelatedLessons.astro
│   ├── lessons/
│   │   ├── catalog.ts
│   │   ├── validate.ts
│   │   └── remark-visualization.ts
│   ├── visualizations/
│   │   ├── registry.ts
│   │   ├── mount.ts
│   │   ├── DiagramViewport.tsx
│   │   ├── PlaybackControls.tsx
│   │   └── simulations/
│   │       └── weighted-sum/
│   │           ├── model.ts
│   │           ├── WeightedSum.tsx
│   │           └── model.test.ts
│   ├── search/
│   │   └── rank.ts
│   ├── chat/
│   │   └── ChatPanel.tsx
│   ├── progress/
│   │   └── storage.ts
│   └── styles/
│       └── global.css
├── server/
│   └── chat/
│       ├── index.ts
│       ├── retrieve.ts
│       └── model-client.ts
├── public/
│   └── diagrams/
├── tests/
│   └── smoke.spec.ts
├── astro.config.mjs
├── package.json
├── package-lock.json
├── Dockerfile
├── compose.yaml
├── compose.chat.yaml
├── nginx.conf
├── nginx.chat.conf
├── .dockerignore
└── README.md
```

ชื่อไฟล์ข้างต้นแสดงตำแหน่งรับผิดชอบของแต่ละส่วน `weighted-sum` เป็น fixture สำหรับตรวจระบบก่อนใส่บทจริง

## สัญญาระหว่างบทเรียนกับแผนภาพ

- `content.config.ts` ตรวจชนิดข้อมูลตาม requirements ส่วน `lessons/catalog.ts` อ่าน collection สำหรับสร้าง route สารบัญ และความสัมพันธ์ย้อนกลับ `validate.ts` ตรวจ ID/slug ซ้ำ ปลายทางที่หาย และวงจร prerequisite โดยให้ build ล้มเหลวพร้อมชื่อบท ข้อความเหตุผลของความสัมพันธ์มาจาก front matter ของผู้เขียน
- หน้า `/lessons/<slug>/` ใช้ slug แยกจาก ID จึงย้ายไฟล์ระหว่างโฟลเดอร์ได้โดยที่ URL และความสัมพันธ์ยังอ้างอิงได้ เก็บสถานะการอ่านด้วย ID เพื่อให้ยังติดตามบทเดิมได้เมื่อแก้ slug ส่วน sidebar และสารบัญในบทใช้ข้อมูลจาก build
- สำหรับภาพทั่วไปเขียน Markdown รูปภาพปกติ สำหรับภาพที่ต้องซูมหรือ simulation ให้ใช้ directive เช่น `::visualization{id="weighted-sum"}` ในตำแหน่งที่จะให้ภาพปรากฏ `remark-visualization.ts` ตรวจ ID กับ registry ระหว่าง build และสร้าง placeholder พร้อมชื่อหรือคำอธิบาย Widget รับเฉพาะข้อมูลที่ประกาศไว้ใน registry และคงบทเป็นไฟล์ `.md` ที่ไม่รับ raw HTML หรือ JavaScript
- `registry.ts` ประกาศ ID, ชนิด, ป้ายกำกับ, ที่อยู่ SVG หรือ loader แบบ dynamic import สำหรับ component แต่ละตัว `mount.ts` โหลดเฉพาะ widget ที่ถูกอ้างในหน้าและเริ่ม mount เมื่อ widget กำลังจะเข้ากรอบอ่านหรือผู้ใช้สั่ง เปิดบทข้อความล้วนได้ทันทีและไม่โหลด simulation bundle
- `model.ts` รับพารามิเตอร์แล้วคืนค่าทุกขั้นของ simulation โดยไม่อ้าง DOM หรือนาฬิกา `*.tsx` จัดการ input และการนำเสนอ `PlaybackControls` ควบคุม step index และเวลา `DiagramViewport` จัดการซูม pan รีเซ็ต โหมดขยาย และคืนโฟกัสหลังปิด dialog ตัดการเคลื่อนไหวที่ไม่จำเป็นเมื่อเปิด reduced motion

```mermaid
flowchart TD
    A["Markdown และ front matter"] --> B["ตรวจเนื้อหาตอน build"]
    C["Registry ของ visualization"] --> B
    B --> D["HTML และสารบัญ"]
    B --> E["ดัชนีค้นหา"]
    D --> F["โหลด widget ที่บทอ้างถึง"]
    C --> F
```

## ค้นหา

สร้าง `/search-index.json` ตอน build จาก collection เดียวกับหน้าบท เก็บชื่อ ตัวย่อ summary และหัวข้อย่อยพร้อม anchor โหลด index เมื่อเข้าใช้ค้นหา จัดอันดับชื่อและตัวย่อที่ตรงทั้งหมดก่อน ตามด้วยชื่อที่ขึ้นต้นตรงกัน และคำที่อยู่ในชื่อ หัวข้อย่อย หรือ summary ใช้ Unicode normalization และจับคำย่อยได้เพื่อรองรับภาษาไทยที่เขียนติดกัน พร้อมทดสอบคำค้นไทยและตัวย่ออังกฤษกับข้อมูลตัวอย่าง

## เพิ่มเนื้อหาภายหลัง

| งาน | สิ่งที่ต้องเพิ่มหรือแก้ | สิ่งที่ระบบจัดการให้ |
|---|---|---|
| เพิ่มบท | ไฟล์ `.md` และ front matter | URL, สารบัญ, ดัชนีค้นหา และลิงก์ย้อนกลับ |
| แทรก simulation เดิม | Directive ที่อ้าง ID ในบท | โหลด simulation จาก registry ณ ตำแหน่งที่อ้างถึง |
| เพิ่ม simulation ใหม่ | โมเดลคำนวณ, component, test ของค่าที่คาดไว้ และรายการใน registry | ตัวควบคุมการเล่น โหมดขยาย และสัญญาการแทรกใช้ร่วมกับ widget เดิม |
| เพิ่มแผนภาพที่ซูมได้ | SVG และรายการใน registry พร้อมคำอธิบาย | กรอบดูภาพ โหมดพอดีกรอบ และปุ่มซูม |

## ผู้ช่วยแชต

```mermaid
flowchart TD
    A["แผงแชตในหน้าเว็บ"] --> B["Nginx"]
    B --> C["Fastify chat service"]
    D["ข้อความจากคลังบทเรียน"] --> C
    C --> E["โมเดลที่ตั้งค่าไว้"]
    E --> C
    C --> B
```

| ส่วน | การออกแบบ |
|---|---|
| React ChatPanel | เปิดได้จาก layout กลาง แสดงและถอดชื่อบทหรือข้อมูล simulation ก่อนส่ง ใช้ประวัติในหน่วยความจำของแผงแชต และใช้ AbortController เมื่อกดหยุดหรือปิดหน้า |
| บริบท simulation | widget ที่รองรับประกาศฟังก์ชันส่ง snapshot แบบข้อมูลอ่านอย่างเดียว เช่น step, inputs และค่าที่แสดง แชตแนบเฉพาะ snapshot ที่ผู้ใช้ยืนยัน ไม่ส่ง DOM ทั้งหน้า |
| HTTP API | `GET /api/chat/status` ระบุว่าตั้งค่าแชตไว้หรือยัง `POST /api/chat` รับคำถาม ประวัติช่วงล่าสุด และบริบท ตอบเป็น SSE ผ่าน `fetch` รองรับ event สำหรับข้อความ แหล่งอ้างอิง การสิ้นสุด และข้อผิดพลาด |
| ดัชนีเนื้อหา | Astro build สร้าง JSON สำหรับแชตที่แยกข้อความตาม heading พร้อม lesson ID และ anchor ใช้ Markdown ชุดเดียวกับหน้าอ่าน ส่งไฟล์ไปเฉพาะ runtime image ของ `chat` |
| การคัดบริบท | เริ่มจากหัวข้อหรือบทที่แนบมา แล้วคัดส่วนที่ตรงคำถามจาก JSON ด้วยการจัดอันดับแบบคำค้นที่ใช้กับไทยและอังกฤษ จำกัดจำนวนส่วนและขนาด input เพื่อควบคุมเวลาและค่าใช้จ่าย |
| แหล่งอ้างอิง | ส่ง ID สั้นกำกับแต่ละส่วนให้โมเดล service ตรวจ ID ที่ถูกอ้างกับส่วนที่ส่งจริงและแปลงเป็น URL ของบทในเว็บ ลิงก์แหล่งอ้างอิงมาจากดัชนีของระบบ |
| การเรียกโมเดล | `model-client.ts` อ่าน base URL, model ID และ API key จาก environment ฝั่ง server กำหนด timeout และส่งต่อสัญญาณยกเลิกไปยัง upstream เลือกผู้ให้บริการหรือโมเดลภายหลัง |
| ความเป็นส่วนตัวและความพร้อม | ตรวจ schema และจำกัดขนาด body บันทึกเฉพาะสถานะและเวลาตอบโดยไม่เก็บ prompt, API key หรือคำตอบ ปิดแชตได้ด้วยการใช้ Compose โหมดอ่าน |

ตรวจด้วยโมเดลจำลองที่ส่ง stream คงที่และจำลอง timeout ได้ แล้วจึงทดสอบกับ endpoint จริงเมื่อผู้ใช้เลือกโมเดล

## Docker Compose

Dockerfile ใช้ Node รุ่น LTS ที่ตรงกับ dependency ที่เลือกตอนสร้างโปรเจกต์ รัน `npm ci` และ build ใน stage แรก จากนั้นทำ runtime target สำหรับ `web` ที่คัดลอกเฉพาะ `dist/` กับ Nginx config และ target สำหรับ `chat` ที่ใช้ Node กับโค้ด server และ JSON ของคลังบทเรียน ตั้ง Nginx ให้เสิร์ฟ route ตามไฟล์ที่ Astro สร้าง และคืน HTTP 404 พร้อมหน้า 404 ของ Astro สำหรับ URL ที่ไม่มี ตรวจ health ผ่าน HTTP ภายใน container ตั้ง mapping เป็น `127.0.0.1:${ML_ATLAS_PORT:-8080}:80` โดยค่าเริ่มต้น

```bash
docker compose up --build -d
docker compose ps
```

เข้า `http://localhost:8080` จากเครื่องที่รัน Compose พอร์ตที่ตั้งได้ช่วยหลบพอร์ตชน ส่วนความคืบหน้าการอ่านยังผูกกับ URL และ browser profile เดิม ดูรูปแบบ host binding ใน [Docker Compose reference](https://docs.docker.com/reference/compose-file/services/#ports)

เมื่อเปิดแชตให้ใช้ `compose.chat.yaml` เพิ่ม `chat` บนเครือข่ายภายในของ Compose และใช้ `nginx.chat.conf` เพื่อส่งต่อ `/api/chat` แบบ same-origin โดยปิด buffering สำหรับ stream ส่งค่า `CHAT_BASE_URL`, `CHAT_MODEL` และ `CHAT_API_KEY` ให้ service `chat` เท่านั้น โหมดอ่านให้ `/api/chat/status` ตอบว่าแชตปิดอยู่ โหมดแชตต้องยังเสิร์ฟบทเรียนได้ระหว่างที่โมเดลปลายทางใช้งานไม่ได้

```bash
docker compose -f compose.yaml -f compose.chat.yaml up --build -d
```

## ลำดับสร้างระยะแรก

1. ทำ Astro shell, หน้าอ่าน Markdown, build และ Compose ให้เปิด URL ตรงและตอบ 404 ได้
2. ทำ schema, ตรวจความสัมพันธ์, สารบัญ, ค้นหา และสถานะการอ่านจากบทตัวอย่างชุดเดียว
3. ทำ directive, กรอบแผนภาพ และ simulation คำนวณตัวอย่างหนึ่งตัว ตรวจคีย์บอร์ด จอเล็ก reduced motion และการอ่านค่าจากผลที่คำนวณจริง
4. ทำแผงแชต ดัชนีแยกตามหัวข้อย่อย และ Compose override ทดสอบการคุยต่อ บริบท simulation แหล่งอ้างอิง และการยกเลิกด้วยโมเดลจำลอง
5. ไล่เกณฑ์รับงานใน requirements จาก container ที่ build ใหม่ทั้งสองโหมด เมื่อผ่านแล้วจึงเริ่มเขียนเนื้อหาจริง
