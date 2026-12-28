# ML Atlas acceptance tests

ทดสอบแบบ black-box จาก `docs/contracts.md` ชื่อ test ทุกข้อขึ้นต้นด้วยรหัส AC

## วิธีรัน

```sh
npm run build                      # E2E ใช้ dist/ ที่ build แล้ว ไม่ build ให้
npx playwright install chromium    # ครั้งแรก
npm run test:e2e                   # project desktop (1440x900) และ mobile (390x844)
npm test                           # Vitest รวม build test ใน tests/build (astro build จริงใน temp dir)
```

Playwright เปิด server เองผ่าน `npm run serve` และไม่ใช้ port 8080

| Server | Web | Chat | Mock |
|---|---|---|---|
| read | 18180 | - | - |
| mock chat | 18181 | 18791 | 18792 |
| mock chat, first-token timeout 500 ms | 18182 | 18793 | 18794 |
| chat ที่ไม่ตั้งโมเดล (`--chat`, ค่า `CHAT_*` ว่าง) | 18183 | 18795 | - |

ทุก server ตั้ง `CHAT_*` และ `OMNIROUTE_*` เป็นค่าว่างใน process env ชัดเจน จึงไม่หยิบค่าจาก `.env`

ทุก UI test fail เมื่อมี console error, uncaught exception หรือ request ออกนอก origin ของแอป ยกเว้น error ที่ test ประกาศว่าตั้งใจให้เกิด

## ทดสอบกับ server ที่เปิดอยู่แล้ว

ตั้งตัวแปรทั้งห้าครบ (เป็น origin ไม่มี `/` ท้าย) แล้ว Playwright จะไม่เปิด server เอง ถ้าตั้งไม่ครบจะ error ทันที

```sh
E2E_READ_URL=... E2E_CHAT_URL=... E2E_UNCONFIGURED_URL=... E2E_TIMEOUT_URL=... E2E_MOCK_MODEL_URL=... npx playwright test
```

`E2E_TIMEOUT_URL` ต้องเป็น server ที่ตั้ง first-token timeout 500 ms ถ้าไม่มี ให้ข้ามด้วย `--grep-invert 'slow model'`

## AC -> test

| AC | ไฟล์ | ชื่อ test (ส่วนขึ้นต้น) |
|---|---|---|
| 01 | - | **อัตโนมัติไม่ได้**: เครื่องนี้ไม่มี Docker |
| 02 | `e2e/reading.spec.ts`, `e2e/server.api.spec.ts` | `AC-02 ...` |
| 03 | `e2e/search.spec.ts`, `e2e/server.api.spec.ts` | `AC-03 ...` |
| 04 | `e2e/relations.spec.ts` | `AC-04 ...` |
| 05 | `build/validation.test.ts`, `build/anchors.test.ts` | `AC-05 ...` |
| 06 | `e2e/diagram.spec.ts`, `e2e/layout.spec.ts`, `e2e/navigation.spec.ts`, `e2e/a11y.spec.ts` | `AC-06 ...` |
| 07 | `e2e/simulation.spec.ts` | `AC-07 ...` |
| 08 | `e2e/simulation.spec.ts` | `AC-08 every step and result is readable without motion` |
| 09 | `build/publish.test.ts` | `AC-09 ...` |
| 10 | `e2e/progress.spec.ts` | `AC-10 ...` |
| 11 | `e2e/chat.spec.ts`, `e2e/chat-panel.spec.ts`, `e2e/chat-markdown.spec.ts`, `e2e/chat.api.spec.ts`, `e2e/a11y.spec.ts`, `build/publish.test.ts` | `AC-11 ...` |
| 12 | `e2e/ask-step.spec.ts` | `AC-12 ...` |
| 13 | `e2e/chat.spec.ts`, `e2e/chat-off.spec.ts`, `e2e/chat.api.spec.ts`, `e2e/server.api.spec.ts`, `build/publish.test.ts` | `AC-13 ...` (**ส่วน Compose อัตโนมัติไม่ได้**: ไม่มี Docker จึงทดสอบด้วยโหมด no-Docker เท่านั้น) |
| 14 | `e2e/language.spec.ts`, `e2e/navigation.spec.ts`, `e2e/a11y.spec.ts` | `AC-14 ...` |
| 15 | `e2e/progress.spec.ts` | `AC-15 ...` |
| 16 | `build/validation.test.ts` | `AC-16 ...` |

## สิ่งที่ยังไม่ครอบคลุม

- การ pinch ทดสอบด้วย gesture สังเคราะห์ของ Chromium เท่านั้น ยังไม่ได้ลองบนอุปกรณ์จริงหรือ Safari
- Nginx, `Dockerfile`, Compose, healthcheck (AC-01, AC-13)
- `data-viz-state="error"` เมื่อโหลด widget ไม่สำเร็จ และการไม่โหลด bundle ของ simulation ในบทที่ไม่มี (ชื่อ chunk ไม่อยู่ในสัญญา)
- การจัดว่า `CHAT_BASE_URL` เป็นภายนอกหรือไม่ (ทดสอบแค่ UI ด้วย status จำลอง) และข้อห้าม log prompt/คำตอบ
