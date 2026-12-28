# ML Atlas

เว็บอ่านความรู้ ML, Deep Learning, LLM และ Advanced LLM สำหรับใช้บนเครื่องตัวเอง มีภาษาไทยและอังกฤษ ค้นศัพท์ แผนภาพ simulation และผู้ช่วยแชตที่เปิดใช้เมื่อต้องการ

- โหมดอ่าน: เว็บ static อย่างเดียว ไม่ต้องมีโมเดลและไม่เรียกบริการภายนอก
- โหมดแชต: เพิ่ม chat service ที่เรียกโมเดลแบบ OpenAI-compatible (Chat Completions)

คำสั่งทั้งหมดรันจาก root ของ repository

## เริ่มเร็วแบบไม่ใช้ Docker

ต้องมี Node.js 24 ขึ้นไป

```bash
npm ci
npm run local          # build แล้วเปิด http://localhost:8080
```

หยุดด้วย `Ctrl+C`

`npm run local` จะ build ใหม่ทุกครั้ง ถ้า build แล้วและต้องการแค่เปิดเว็บ ใช้ `npm run serve`

ทั้งสองคำสั่งรับตัวเลือกหลัง `--` เช่น `npm run local -- --chat`

## รันด้วย Docker Compose

```bash
docker compose up --build -d   # http://localhost:8080
docker compose ps              # ดูสถานะ healthy
docker compose logs -f web
docker compose down
```

เปลี่ยนพอร์ตหรือเปิดให้เครื่องอื่นในเครือข่ายเข้าได้:

```bash
ML_ATLAS_PORT=9000 docker compose up --build -d
ML_ATLAS_BIND=0.0.0.0 docker compose up --build -d   # ไม่มีระบบ login ทุกคนในเครือข่ายเข้าถึงได้ รวมถึงแชต
```

สถานะอ่านจบและบทล่าสุดเก็บใน browser ผูกกับ URL (รวมพอร์ต) ถ้าเปลี่ยนพอร์ต ข้อมูลเดิมจะไม่ปรากฏ

## โหมดแชต

### ตั้งค่าโมเดล

ใส่ในไฟล์ `.env` ที่ root (ไฟล์นี้ถูก ignore โดย git และ Docker build)

```dotenv
CHAT_BASE_URL=https://your-endpoint.example/v1
CHAT_MODEL=your-model-id
CHAT_API_KEY=your-key        # เว้นได้ถ้า endpoint ไม่ต้องใช้ key
```

`CHAT_BASE_URL` ต้องรวม `/v1` service จะเรียก `{CHAT_BASE_URL}/chat/completions`

### ชื่อตัวแปร `OMNIROUTE_*` ที่มีอยู่แล้วใน `.env`

ไม่ต้องเปลี่ยนชื่อ ถ้า **ไม่ได้ตั้ง** `CHAT_BASE_URL` ระบบใช้ค่าเดิมให้:

| ใช้เป็น | ค่าสำรองจาก |
|---|---|
| `CHAT_BASE_URL` | `OMNIROUTE_API_URL` |
| `CHAT_MODEL` (ถ้าไม่ได้ตั้ง) | `OMNIROUTE_MODEL_NAME` |
| `CHAT_API_KEY` (ถ้าไม่ได้ตั้ง) | `OMNIROUTE_API_KEY` |

- ถ้าตั้ง `CHAT_BASE_URL` แล้ว จะไม่ใช้ `OMNIROUTE_*` ใดเลย เพื่อไม่ส่ง key ไปผู้ให้บริการอื่น ต้องตั้ง `CHAT_MODEL` และ `CHAT_API_KEY` ของ endpoint นั้นเอง
- "ไม่ได้ตั้ง" หมายถึงไม่มีตัวแปรนั้นเลย ค่าว่าง (`CHAT_MODEL=`) ถือว่าตั้งแล้ว
- ตัวแปรใน shell ชนะค่าใน `.env` เสมอ
- `OMNIROUTE_API_URL` ต้องเป็น base URL ที่ลงท้าย `/v1` เช่นเดียวกับ `CHAT_BASE_URL`

### เปิดแชต

```bash
# ไม่ใช้ Docker
npm run local -- --chat

# Docker Compose
docker compose -f compose.yaml -f compose.chat.yaml up --build -d
docker compose -f compose.yaml -f compose.chat.yaml logs -f chat
```

ปิดโหมดแชต ต้องระบุไฟล์ทั้งสองเหมือนตอนเปิด ไม่เช่นนั้น container `chat` จะค้างอยู่:

```bash
docker compose -f compose.yaml -f compose.chat.yaml down
```

หรือสลับกลับไปโหมดอ่านโดยไม่หยุดเว็บก่อน:

```bash
docker compose up --build -d --remove-orphans
```

**โมเดลรันบนเครื่องเดียวกัน (เช่น Ollama, LM Studio)** ใน Docker คำว่า `localhost` หมายถึงตัว container ให้ใช้ `http://host.docker.internal:<port>/v1` บน Linux โมเดลอาจต้องฟังที่ `0.0.0.0` ด้วย

### ข้อมูลที่ส่งและที่บันทึก

- ส่งให้โมเดล: คำถาม ประวัติล่าสุดไม่เกิน 8 ข้อความ ส่วนของบทเรียนที่คัดมา (ไม่เกิน 6 ส่วน) และค่าจาก simulation เมื่อกดแนบ
- หน้าแชตจะแจ้งเมื่อ endpoint อยู่นอกเครื่อง
- log มีเฉพาะ method, path, status, เวลา และรหัส error ไม่มีคำถาม คำตอบ หรือ key
- key อยู่ใน chat service เท่านั้น ไม่เข้า `dist/` หรือ image ของ `web`
- เมื่อ `ML_ATLAS_BIND` เป็น loopback (ค่าเริ่มต้น) แชตรับเฉพาะการเรียกผ่าน `localhost`, `127.0.0.1` หรือ `[::1]` เพื่อกัน DNS rebinding

## โหมดโมเดลจำลอง

ใช้ลองแชตโดยไม่เรียกโมเดลจริง โหมดนี้ไม่อ่าน `.env`

```bash
npm run local -- --mock
```

พิมพ์ marker ในคำถามเพื่อจำลองสถานการณ์:

| ข้อความในคำถาม | สิ่งที่เกิด |
|---|---|
| (ไม่มี marker) | ตอบทีละส่วน มีแหล่งอ้างอิงถ้าพบในคลัง |
| `[mock:slow]` | ตอบช้า ใช้ลองกดหยุด |
| `[mock:fail-before-stream]` | ล้มเหลวก่อนเริ่มตอบ |
| `[mock:fail-mid-stream]` | ล้มเหลวกลางคำตอบ |

ตอน start จะพิมพ์ URL ของ `/__mock/stats` ค่า `aborted` เพิ่มเมื่อการกดหยุดไปถึงโมเดล

จำลอง timeout: `CHAT_FIRST_TOKEN_TIMEOUT_MS=500 npm run serve -- --mock` แล้วถาม `[mock:slow]`

ใน Docker Compose (ต้องตั้ง `CHAT_API_KEY=` ว่าง เพื่อไม่ให้ key จริงจาก `.env` ถูกส่งให้ mock):

```bash
CHAT_BASE_URL=http://mock-model:8788/v1 CHAT_MODEL=mock CHAT_API_KEY= \
  docker compose -f compose.yaml -f compose.chat.yaml --profile mock up --build -d
docker compose -f compose.yaml -f compose.chat.yaml --profile mock down
```

หน้าแชตจะแสดงคำเตือนโมเดลภายนอกในกรณีนี้ เพราะ `mock-model` ไม่ใช่ชื่อ localhost

## ตัวแปรแวดล้อม

| ตัวแปร | ค่าเริ่มต้น | ความหมาย |
|---|---|---|
| `ML_ATLAS_PORT` | `8080` | พอร์ตของเว็บ |
| `ML_ATLAS_BIND` | `127.0.0.1` | ที่อยู่ที่เปิดรับ ถ้าไม่ใช่ loopback แชตจะไม่ตรวจ `Host` |
| `CHAT_BASE_URL` | ว่าง | base URL ของโมเดล รวม `/v1` |
| `CHAT_MODEL` | ว่าง | ชื่อโมเดล ถ้าไม่มีสองค่านี้ แชตแสดงว่ายังไม่ตั้งค่า |
| `CHAT_API_KEY` | ว่าง | ส่งเป็น `Authorization: Bearer` เมื่อมีค่า |
| `CHAT_FIRST_TOKEN_TIMEOUT_MS` | `30000` | เวลารอข้อความแรก สูงสุด `300000` |
| `CHAT_IDLE_TIMEOUT_MS` | `30000` | เวลารอระหว่างข้อความ สูงสุด `300000` |
| `CHAT_PORT` | `8787` | พอร์ตภายในของ chat service (Docker ใช้ 8787 เสมอ) |
| `CHAT_HOST` | `127.0.0.1` | ใช้เมื่อรัน `npm run chat` เอง (`local.mjs` บังคับ `127.0.0.1`, container ใช้ `0.0.0.0`) |
| `CHAT_INDEX_PATH` | `dist-chat/chat-index.json` | ดัชนีบทเรียนของแชต |
| `MOCK_HOST` | `127.0.0.1` | โมเดลจำลอง |
| `MOCK_PORT` | `8788` | โมเดลจำลอง |
| `MOCK_MODE` | `success` | โหมดเริ่มต้นของโมเดลจำลอง (marker ในคำถามชนะ) |

timeout ของแชตตั้งได้ไม่เกิน 5 นาที เพราะ `fetch` ของ Node ตัดการรอที่ 300 วินาที ค่าที่เกินทำให้ service ไม่ start

## เพิ่มบทเรียน

1. สร้างสองไฟล์ `src/content/lessons/{track}/{name}.th.md` และ `{name}.en.md` โดย `{track}` คือ `ml`, `deep-learning`, `llm` หรือ `advanced-llm`
2. ใส่ front matter

   ```yaml
   ---
   id: softmax              # เหมือนกันทั้งสองภาษา ใช้อ้างจากบทอื่น
   slug: softmax            # อยู่ใน URL
   locale: th
   title: ฟังก์ชัน softmax
   summary: สรุปหนึ่งถึงสองประโยค
   track: ml                # ต้องตรงกับโฟลเดอร์
   order: 2                 # ลำดับในเส้นทาง
   status: draft            # draft หรือ published
   aliases: [ซอฟต์แมกซ์]
   relations:
     - type: prerequisite   # prerequisite | related | application
       target: dot-product  # id ของบท ไม่ใช่ slug
       reason: เหตุผลหนึ่งประโยค
   ---
   ```

3. เขียนเนื้อหาเป็น Markdown
   - หัวข้อ `##` และ `###` ต้องมี anchor เช่น `## ภาพรวม {#overview}` และชุด anchor ของสองภาษาต้องตรงกัน
   - ห้ามใช้ `#` (h1) และ raw HTML รวมถึง `<!-- -->`
   - สมการ `$...$` และ `$$...$$`
   - ลิงก์ภายในเป็น path เต็ม เช่น `/th/lessons/attention/#overview`
   - รูปต้องอยู่ใน `public/`
4. เปลี่ยนเป็น `status: published` ทั้งสองไฟล์ แล้ว build ใหม่ (`npm run local` หรือ `docker compose up --build -d`)

ไม่ต้องแก้ route สารบัญ ผลค้นหา และดัชนีของแชตสร้างจากไฟล์ชุดนี้ บท `draft` ไม่ปรากฏบนเว็บ และมีภาษาเดียวได้

ถ้าข้อมูลผิด build จะหยุดพร้อมรายการ `[ml-atlas] <CODE> file=... id=...` ให้แก้ตามไฟล์ที่ระบุ

## เพิ่มแผนภาพที่ซูมได้

1. วางไฟล์ SVG ที่ `public/diagrams/<id>.svg`
2. เพิ่มรายการใน `src/visualizations/meta.ts` ด้วย `kind: 'diagram'`, `label` และ `description` สองภาษา, `src: '/diagrams/<id>.svg'` และ `hotspots` (`x`, `y`, `width`, `height` เป็น % ของกรอบภาพ)
3. แทรกในบททั้งสองภาษา: `::visualization{id="<id>"}`

เว็บส่ง SVG พร้อม `Content-Security-Policy` ที่ห้าม script และห้ามโหลดไฟล์ภายนอก ใช้ `style` ในไฟล์ได้

แผนภาพธรรมดาที่ไม่ต้องซูม ใช้ `![คำอธิบาย](/diagrams/<file>.svg)` ได้เลย

## เพิ่ม simulation

1. สร้าง `src/visualizations/simulations/<id>/model.ts` เป็น `SimulationModel` (ดู `src/visualizations/simulation.ts`) ฟังก์ชัน `compute` รับ input แล้วคืนค่าทุกขั้น ห้ามใช้ DOM หรือเวลา
2. เขียน `model.test.ts` ตรวจค่าที่คำนวณมือได้
3. สร้าง component `.tsx` ในโฟลเดอร์เดียวกัน
4. เพิ่มรายการ `kind: 'simulation'` ใน `src/visualizations/meta.ts`
5. ผูก dynamic import ตาม `id` ใน `src/visualizations/registry.ts`
6. แทรกในบท: `::visualization{id="<id>"}` (ใช้ได้ครั้งเดียวต่อไฟล์)
7. วัดความสูงแล้วจองที่ใน `src/styles/widgets.css` ไม่เช่นนั้นหน้าจะขยับตอน simulation โหลด
   - เปิดบทด้วย `npm run local` (โหมดอ่าน ยังไม่มีปุ่มถามขั้นนี้) เลื่อนให้ simulation โหลด แล้วรันใน console ของ browser ก่อนเพิ่มกฎ:

     ```js
     const w = document.querySelector('[data-viz-id="<id>"] .viz-widget');
     w.getBoundingClientRect().height + parseFloat(getComputedStyle(w).marginTop);
     ```

   - เพิ่มกฎตามแบบของ `weighted-sum`: ใส่ค่าที่วัดได้ใน `--viz-base`, ตั้ง `--viz-extra: calc(var(--viz-base) + var(--sim-ask-space, 0px))` และ `min-height` ของ `.viz-widget`
   - วัดซ้ำทั้งภาษาไทยและอังกฤษที่จอแคบ ถ้าแถวปุ่มตัดบรรทัดจนสูงขึ้น ให้เพิ่มกฎ `@container` แยกตามภาษา
   - ถ้าแก้ปุ่มหรือข้อความของ simulation ภายหลัง ต้องวัดใหม่ อ่านคำอธิบายของ `--viz-extra` ในไฟล์นั้นประกอบ

ใช้ `weighted-sum` เป็นตัวอย่าง

## ทดสอบ

```bash
npm test                 # unit test ทั้งหมด (Vitest)
npx vitest run server/   # เฉพาะ chat, mock และ local server
npm run typecheck        # astro check และ tsc
npm run test:e2e         # Playwright (ครั้งแรกต้องติดตั้ง browser: npx playwright install)
```

การทดสอบใช้โมเดลจำลองเท่านั้น ไม่เรียกโมเดลจริง

## แก้ปัญหา

| อาการ | สาเหตุและวิธีแก้ |
|---|---|
| `port 8080 is already in use` | ปิดโปรแกรมเดิม (`lsof -nP -iTCP:8080 -sTCP:LISTEN`) หรือ `ML_ATLAS_PORT=9000 npm run serve` พอร์ต 8787 และ 8788 ของแชตและ mock เปลี่ยนด้วย `CHAT_PORT`, `MOCK_PORT` |
| `no built site at .../dist` | รัน `npm run build` หรือใช้ `npm run local` |
| แก้บทแล้วหน้าเว็บไม่เปลี่ยน | ต้อง build ใหม่ แล้ว refresh |
| แผงแชตบอกว่าปิดอยู่ | กำลังรันโหมดอ่าน ใช้ `--chat` หรือ `compose.chat.yaml` |
| แชตบอกว่ายังไม่ตั้งค่า | ไม่มี `CHAT_BASE_URL` หรือ `CHAT_MODEL` (หรือค่าสำรอง) |
| `... is not a valid http(s) URL` | ตรวจตัวแปรที่ข้อความระบุ (`CHAT_BASE_URL` หรือ `OMNIROUTE_API_URL`) ต้องขึ้นต้น `http://` หรือ `https://` ไม่มี user, password หรือ query |
| แชตใช้ไม่ได้เมื่อเปิดเว็บด้วยชื่อเครื่องหรือ IP (403) | เปิดผ่าน `http://localhost:8080` หรือถ้าตั้งใจเปิดให้เครือข่าย ตั้ง `ML_ATLAS_BIND=0.0.0.0` แล้ว start ใหม่ |
| แชตตอบ error ทันที (502) | endpoint ปิดอยู่ URL ขาด `/v1` ชื่อโมเดลหรือ key ผิด หรือใช้ `localhost` จาก Docker |
| แชตหมดเวลา (504) | โมเดลช้า เพิ่ม `CHAT_FIRST_TOKEN_TIMEOUT_MS` โมเดลที่คิดก่อนตอบนานอาจต้องเพิ่มด้วย |
| แชตใช้ไม่ได้ใน Docker แต่บทเรียนเปิดได้ | ดู `docker compose -f compose.yaml -f compose.chat.yaml logs chat` |
| คำตอบไม่มีแหล่งอ้างอิง | ไม่พบบทที่ตรงกับคำถาม ลองใส่ชื่อบทหรือตัวย่อ หรือถามจากหน้าบทเรียน การค้นของแชตใช้คำในคำถามล่าสุด ถ้าไม่พบอะไรและไม่ได้แนบบท จะค้นซ้ำโดยรวมคำถามก่อนหน้าอีกหนึ่งข้อ |

## โครงสร้างฝั่ง server

| ไฟล์ | หน้าที่ |
|---|---|
| `scripts/local.mjs` | เสิร์ฟ `dist/` และ proxy `/api` แบบไม่ใช้ Docker พฤติกรรมเดียวกับ Nginx |
| `server/chat/` | chat service (`index.ts` API, `retrieve.ts` คัดบท, `model-client.ts` เรียกโมเดล) |
| `server/mock-model/` | โมเดลจำลอง |
| `nginx.conf`, `nginx.chat.conf` | เว็บโหมดอ่านและโหมดแชต ส่วน static ต้องเหมือนกัน |

รายละเอียด API และพฤติกรรมอยู่ใน `docs/contracts.md`
