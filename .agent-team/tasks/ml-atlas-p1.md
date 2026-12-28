# ml-atlas-p1
Status: completed (ยกเว้น AC-01 และส่วน Compose ของ AC-13 ที่ต้องมี Docker)
Objective: ระบบ ML Atlas ระยะแรก (โหมดอ่าน + โหมดแชต) รันบน localhost ได้ถูกต้อง และ QA ตรวจ UX/UI ด้วยชุด skill ux-design
Acceptance criteria: AC-01 ถึง AC-16 ใน requirements/ml-atlas-requirements.md และรายงานตรวจ UX/UI ของ QA ครบทุก skill ในเป้าหมาย พร้อมแก้ข้อที่รุนแรง
Owners:
- S0 software_eng: docs/contracts.md
- A1-A4 frontend: package.json, lockfile, astro.config.mjs, tsconfig.json, src/**, public/**, .gitignore
- B1-B3 backend: server/**, scripts/local.mjs, Dockerfile, compose*.yaml, nginx*.conf, .dockerignore, README.md
- Q1-Q4 qa_tester: tests/**, playwright.config.ts, รายงาน QA
- R1-R2 code_reviewer: อ่านอย่างเดียว
Dependencies: S0 -> A1 -> A2 -> A3 -> A4 -> B3 -> Q3 ; S0 -> B2, Q1 ; A1 -> B1 ; A3+B1 -> Q2, R1 ; B3 -> R2, Q4 (UX/UI)
Checkpoints:
- 2026-12-28 อ่าน requirement ครบ แผนส่งผู้ใช้แล้ว ผู้ใช้ตั้งเป้าหมายให้ทำต่อ
- 2026-12-28 ทดลอง Astro 7.5.3 ในโปรเจกต์ชั่วคราว ผลอยู่ใน Risks / decisions
- S0 รับงานแล้ว: docs/contracts.md
- Master วางฐาน package.json, tsconfig.json, src/contracts/*.ts (npm install, tsc exit 0)
- B1+B2+B3 รับงานแล้ว (Docker/Nginx ยังไม่เคยรัน) ; Q1 รับงานแล้ว (344 E2E, 18 build tests ยังไม่ได้รัน)
- B4 รับงานแล้ว (คำถามต่อเนื่อง §9 ข้อ d)
- A1+A2 รับงานแล้ว (หน้าอ่าน สองภาษา ค้นหา validate)
- R1 รับงานแล้ว: HIGH 1 (SVG รัน script), MEDIUM 3 ส่งแก้เป็น B5
- B5 รับงานแล้ว (แก้ R1 ครบ)
- A3+A4 รับงานแล้ว
- R2 รับผลแล้ว (HIGH: ปุ่มส่งหลุดจอเตี้ย, regex exponential) ; B6 แก้ฝั่ง server แล้ว ; Q4a รับผลแล้ว (F01-F11)
- Q4b รับผลแล้ว (F-01..F-16) Master ปรับ contract §2 §3 §4 §6 §7 §9 §10 §11 §12
- D1 รับงานแล้ว: บั๊ก 10 ข้อ + log scroll CONFIRMED ครบ 4 mantras (สคริปต์ใน scratchpad/dbg) ส่งต่อ A5 ส่วนที่ 2 แล้ว
- Q5 รับงานแล้ว: เทสต์ใหม่ 55 ชื่อ แดงบน build เก่า 48 อีก 7 เป็น guard ; รวม E2E 441
- A5 รับงานแล้ว: Master รันซ้ำ typecheck 0, npm test 280 passed, test:e2e 441 passed (แก้ความคาดหวัง 1 เทสต์ให้ตรง §2)
- Master แก้ไฟล์ค้างเมื่อ client ตัดก่อนเริ่มส่ง (scripts/local.mjs sendFile + เทสต์ใน server/local.test.ts): ก่อน 300/300 ค้าง หลัง 0 ; server 154 passed
- R3 รับผลแล้ว: Approved with suggestions (อ่านโค้ดอย่างเดียว) ; Master วัด N4 แล้วยกเป็น HIGH (คำตอบ 710 ตัวอักษรที่นิยาม macro ใช้ 14.7 วินาที) และยืนยัน N1 ที่ 320px
- Q6a รับผลแล้ว: refactoring-ui 9/10, web-typography 9/10, steve-jobs 4/10, ios-hig 2/3 ข้อที่ใช้ได้ ; MEDIUM ใหม่: สารบัญหายที่ 1216-1439px เมื่อเปิดแชต, แชต 844x390 เหลือ 80px
- Q6b รับผลแล้ว: งาน 12 ข้อผ่าน 92/96 รอบ (งาน 11 ตกด้วย keyboard) ; ux-heuristics 6/10, design-everyday-things 8/10, microinteractions 9-10, lean-ux 1/10 (วัดกระบวนการทีม), hooked-ux 8/10
- D2 รับงานแล้ว: บั๊ก 12 ข้อ CONFIRMED ครบ 4 mantras (scratchpad/d2) ; Master รันซ้ำ: คำตอบ 633 ตัว (sqrt ซ้อน 90 ชั้น) ทำให้แท็บล่มจริง ; Master ปรับ contract §9 §10 §11 §12 และเพิ่มรูปแบบสมการใน INSTRUCTIONS
- A6 และ Q7 รับงานแล้ว
Evidence:
- Master รัน npx vitest run server/ ซ้ำ: 93 passed, exit 0
- Master รันซ้ำ 2026-12-29: typecheck 0 errors, test:e2e 344 passed, vitest tests/build 18 passed, vitest server/ 144 passed (20/20 รอบใต้โหลด)
- Master รันกับโค้ดสุดท้าย 2026-12-29: typecheck 0 errors, build 22 หน้า, npm test 299 passed, test:e2e 510 passed
Risks / decisions:
- env ของแชตใช้ CHAT_BASE_URL, CHAT_MODEL, CHAT_API_KEY ห้ามอ่านหรือพิมพ์ค่าใน .env
- เครื่องนี้ไม่มี Docker หรือ container runtime ยังไม่ติดตั้งให้เอง AC-01 และส่วน Compose ของ AC-13 ตรวจจาก container จริงไม่ได้จนกว่าผู้ใช้จะมี runtime
- เพิ่มคำสั่งรันบน localhost:8080 ที่ไม่ใช้ Docker (scripts/local.mjs) ให้พฤติกรรม route ตรงกับ Nginx
- Astro: front matter `slug` ทับ entry ID ต้องใช้ generateId ; raw HTML ผ่านออกมาจริง ต้องให้ build ล้มเหลว ; remark-directive กินข้อความอย่าง 10:30 ต้องคืนข้อความเดิม
- ใช้ OMNIROUTE_* เป็นค่าสำรองของ CHAT_* ใน local.mjs --chat และ compose.chat.yaml ; การทดสอบใช้ --mock เท่านั้น ไม่เรียกโมเดลจริง
- ข้อจำกัดที่ยอมรับ: คำถามต่อเนื่องแบบ "ยกตัวอย่างหน่อย" โดยไม่แนบบท อาจดึงบทอื่นที่มีหัวข้อ "ตัวอย่าง" (ประวัติยังส่งให้โมเดล) ค่อยทบทวนเมื่อมีเนื้อหาจริง
- ไม่รับจาก audit: รวมกลุ่ม relation ที่ชี้บทเดียวกัน (ขัด requirements §2), nowrap ศัพท์ไทยเป็นรายคำ, Dark Mode (นอก §5) ; รอผู้ใช้ตัดสิน: ค้นในเนื้อบท (นอก FR-04)
- Master ตัดสินจาก Q6b: header sticky ทุกความสูงจอ แถบสารบัญไม่ค้างบนจอเตี้ย ; บันทึก visit ซ้ำเมื่อกลับมาที่แท็บ ; ไม่ทำ migration ของข้อมูลที่ไม่มี recent (ยังไม่เคยมีผู้ใช้เวอร์ชันนั้น)
- Q7 รับผลแล้ว: E2E ใหม่ของบั๊ก 12 ข้อ แดงบน build เก่า 51 (ผ่าน 421/472 ไม่รวม *.api, slow-model และเคสคำตอบใหญ่) ยังไม่ได้รันกับ src ปัจจุบัน
- 2026-12-29 ผู้ใช้สั่งพัก: เครื่องแรมเต็ม (8 GB) ห้ามเปิด localhost:8080 และห้ามรัน build/เบราว์เซอร์/ชุดทดสอบ จนกว่าผู้ใช้จะบอก ; ปิด server 18280-18282 แล้ว ; รอบหน้ารันทีละชุดด้วย --workers=1
- A6 รับ handoff แล้ว (โค้ดครบ 12 ข้อ + V1-V4 + LOW 2): frontend รัน typecheck 0, vitest src 123, build 22 หน้า หลังแก้ครั้งสุดท้าย ; E2E บางส่วนก่อนแก้เมนู 339 ผ่าน 3 ไม่ผ่าน (navigation.spec.ts:65 mobile แก้แล้วยังไม่รันซ้ำ, chat-markdown locator x2 Master แก้แล้วยังไม่รัน) ; Master อ่าน parseAnswer/renderAnswer/disclosure แล้ว ยังไม่ได้รันเอง
Next action: ผู้ใช้เปิดระบบเองด้วย npm run local เมื่อเครื่องพร้อม ; ตรวจ Docker/Nginx เมื่อมี container runtime ; ลองแชตกับโมเดลจริง
