# ระบบเช็คชื่อด้วยใบหน้าและเข้าสอบ — รร.ราชประชานุเคราะห์ 60

สรุปสำหรับ Claude ในการปรับปรุงครั้งต่อไป · ผู้ใช้/เจ้าของ: นายธนกร วุฒินันท์สุระสิทธิ์ (ครู) · คุยภาษาไทย

## ลิงก์
- เว็บจริง (Netlify, deploy อัตโนมัติเมื่อ push `main`): https://resplendent-nougat-bf0375.netlify.app
- GitHub: `rpg60tanakon-source/face-attendance-rp60`
- Supabase project ref: `jkbswhlpaxymifavdasc` (URL + anon key อยู่ใน `src/config.js`)
- โฟลเดอร์ข้างๆ `../ระบบแจ้งซ่อม` เป็นอีกโปรเจกต์ (ระบบแจ้งซ่อม คนละ repo/คนละ Supabase) — อย่าสับสน

## Stack / โครงสร้าง
- Static site ไม่มี build: React 18 UMD + Babel standalone (`<script type="text/babel">`) + supabase-js + face-api.js + JSZip + Font Awesome 6 (CDN) — ดู `index.html`
- ทุกไฟล์ `.jsx` แชร์ global scope (ฟังก์ชัน/const ระดับบนใช้ข้ามไฟล์ได้) ลำดับโหลดอยู่ท้าย `index.html` — ไฟล์ใหม่ต้องเพิ่ม `<script>` ที่นั่น
- `src/config.js` Supabase, threshold ใบหน้า
- `src/data.jsx` `DB` object (ทุก query Supabase) + `FaceHelper` + ปีการศึกษา (`DB.currentYear()`, `loadCurrentYear`, `setCurrentYear`)
- `src/ui.jsx` Sidebar (`NAV_GROUPS`), MobileBar, PageHeader (ไอคอนจาก `PAGE_ICONS` ตามชื่อหัวเพจ), Card, StatCard, Modal, `useCamera`
- `src/auth.jsx` บัญชี+สิทธิ์ (ดูหัวข้อ "บัญชีผู้ใช้") · `src/app.jsx` router (state `page`), `useStaff`, `PageGate`, `requireAdmin(action)`, `showToast`
- `src/exam-data.js` ข้อสอบฝังในโค้ด `window.EXAM_SUBJECTS_BUILTIN` (3 วิชา) · แต่ละวิชามี `rooms: {ห้อง: รหัสผ่าน}` ของตัวเอง
- `src/docx-parser.js` แปลง .docx → ข้อสอบ (ในเบราว์เซอร์)
- Screens: home, register-student, students, register-subject, attendance, reports, exam, exam-results, exam-manage, omr, gov-rank
- `src/screens-random.jsx` สุ่มนักเรียน: เมนูแยก `random` (เลือกวันที่/วิชา/ห้อง, ล็อก admin) + ปุ่ม 🎲 ในหน้ารายงานการเข้าเรียน (Modal, สุ่มจากแถวที่กรองอยู่) · `RandomPicker({pool, storeKey})` สุ่มจากคนที่เช็คชื่อแล้ว (ไม่เอาสถานะ absent, ไม่ซ้ำคน) · ไม่ซ้ำจนครบรอบ เก็บ id ที่สุ่มแล้วใน localStorage `randomPicked:v1` คีย์ `วันที่|วิชา|ห้อง` (สองจุดใช้คีย์เดียวกัน) · สุ่มครั้งละ 1–10 คน · เสียงจาก Web Audio (ไม่ต้องมีไฟล์, เปิด/ปิด `randomSound`) · เต็มจอใช้ portal ไปที่ body (Modal มี backdrop-filter ทำให้ fixed ไม่เต็มจอ) · ใช้ crypto.getRandomValues
- `src/screens-gov-rank.jsx` (เมนู "จัดลำดับคะแนนสอบ", admin): ตารางกรอกคะแนนสอบพนักงานราชการ รหัสสอบ/ชื่อ/ภาค ก ข ค (คะแนนเต็มกำหนดได้ต่อชุด `sheet.max`, ค่าเริ่มต้น 100/100/50, ใช้คะแนนดิบรวม ไม่ถ่วงน้ำหนัก) → ลำดับอัตโนมัติ (รวม → ก → ข → ค → รหัสสอบน้อย=สมัครก่อน, เทียบแบบตัวเลข) · **เก็บใน localStorage `govRank:v1` เท่านั้น ไม่ขึ้น Supabase (ผู้ใช้เลือกเพราะเป็นข้อมูลผู้สมัคร)** · หลายชุด (ตำแหน่ง/รอบ) · วางจาก Excel (Tab/CSV, จัดคอลัมน์อัตโนมัติ: ข้ามคอลัมน์ลำดับ/รวมชื่อ-นามสกุลที่แยกคอลัมน์, ปุ่มแทนที่หรือต่อท้าย), ปุ่มล้างข้อมูลทั้งหมด, ส่งออก CSV, สำรอง/นำเข้า JSON, พิมพ์ผ่าน `.print-root`

## UI / ธีม
- ธีมสว่าง สีหลักส้ม `--primary #f47c1c`, สีรองน้ำเงิน `--accent #145da0` — ทุกหน้าใช้ `var(--...)` ปรับธีมที่ `:root` ใน `index.html` จุดเดียว
- เพิ่มเมนู: แก้ `NAV_GROUPS` (ui.jsx) + `case` ใน `renderPage` (app.jsx) + ไอคอนใน `PAGE_ICONS`
- หน้าที่ต้องมีสิทธิ์: เพิ่มใน `PAGE_PERMS` (auth.jsx) ที่เดียว → ล็อกหน้า + 🔒 ในเมนู + ซ่อนเมนูจากคนที่ไม่มีสิทธิ์
- ชื่อผู้พัฒนาแสดง 2 จุด: ท้าย sidebar (`.sidebar-dev`) + subtitle หน้าหลัก — ผู้ใช้อยากให้เด่น

## ฐานข้อมูล (Supabase, RLS เปิด public ทุก policy)
- `students` (room, number, face_descriptors JSONB, photo_url) · storage bucket `face-photos`
- `subjects` (วิชาสำหรับเช็คชื่อ — คนละอันกับวิชาสอบ)
- `attendance` (+ `academic_year`, `room` = snapshot ห้อง ณ ตอนเช็คชื่อ; unique student+subject+date)
- `exam_results` (subject_code/name, room, score, total, answers JSONB, violations, academic_year, auto_score, needs_grading, graded, manual_scores)
- `exam_subjects` (วิชาสอบที่อัปโหลดผ่านเว็บ: code, name, duration_minutes, rooms, questions)
- `app_settings` (key `current_academic_year`)
- SQL: `supabase-setup.sql` (ตั้งต้น) + `migration-phase-a.sql` + `migration-phase-b1.sql` — **รันครบแล้วทั้งหมด** (รวม UPDATE policy ของ exam_results)
- `migration-phase-d.sql`: `exam_subjects.hide_score` (โหมดไม่แจ้งคะแนน ติ๊กในหน้าจัดการข้อสอบ, วิชาฝังในโค้ดแสดงคะแนนเสมอ) + คอลัมน์คำนวณ `exam_subjects.question_count`, `students.face_count` (ให้หน้าเข้าสอบ/รายชื่อโหลดแบบเบา)
- รายงานการเข้าเรียน: ปุ่ม "รายชื่อคนไม่มาเรียน" = นักเรียนในห้องที่มีคนเช็คชื่อ (วันที่+วิชาที่เลือก, หรือห้องที่กรอง) แต่ไม่มีบันทึก · ใช้ `DB.getStudentsLight` เทียบห้องแบบไม่สนจุด/ช่องว่าง · ห้องที่ไม่มีใครเช็คชื่อเลยจะไม่ขึ้น · ดาวน์โหลด CSV ได้
- `migration-phase-e.sql`: `students.leaving` (นักเรียนคาดว่าจะลาออก) — ปุ่ม 🚪 ในหน้ารายชื่อนักเรียน + ตัวกรอง · ไม่นับในยอด "มาเรียนแล้ว x/N" หน้าเช็คชื่อ และไม่ขึ้นในรายชื่อคนไม่มาเรียน (แต่ยังสแกนหน้าเช็คชื่อได้ ถ้ามาเรียนวันนั้นนับเป็นคนมา) · **รัน SQL แล้ว + deploy แล้ว (16 ธ.ค. 2569)**
- `migration-phase-f.sql`: `exam_results.student_number` INTEGER → TEXT (รหัสสอบพนักงานราชการ เช่น 01001) · **รันแล้ว + deploy แล้ว (16 ธ.ค. 2569)**
- `migration-phase-c.sql`: `attendance.location` (สถานที่เรียน) — รายการห้องอยู่ที่ `LEARNING_LOCATIONS` ใน data.jsx · เลือกตอนเช็คชื่อ (บังคับ, จำใน localStorage `attendanceLocation`) · รายงานมีคอลัมน์ + ตัวกรอง + CSV · `getAttendance`/`markAttendance` join students แบบเบา (ไม่ดึง face_descriptors)

## บัญชีผู้ใช้ + สิทธิ์ (ก้อนที่ 1 — ตั้งค่า Supabase ครบแล้ว 30 ธ.ค. 2569, ผู้ใช้ทดสอบสร้างหัวหน้าห้องและล็อกอินจริงผ่าน)
- ผู้ใช้เลือก: ผู้ดูแลสูงสุดเพิ่มผู้ใช้เอง (มีได้หลายคน) · ครูเห็นเฉพาะข้อสอบ/ผลสอบวิชาตัวเอง · หน้าเช็คชื่อต้องล็อกอิน · หัวหน้าห้องมีบัญชีเช็คชื่อได้ · ครูไม่เกิน ~10 คน (อาจเพิ่ม)
- `staff` (migration-phase-g): role `super`/`teacher`(perms: attendance, students, exams, results, gov)/`monitor`(ผูก `room`, เช็คชื่อห้องตัวเองเท่านั้น) · trigger กันผู้ดูแลสูงสุดคนสุดท้าย · ปิดบัญชีแทนการลบ
- ล็อกอินด้วย Supabase Auth: อีเมล = `<ชื่อผู้ใช้>@rp60.invalid` (ไม่ส่งเมล) · เพิ่ม/แก้/ตั้งรหัส ผ่าน Edge Function `staff-admin` (`supabase/functions/staff-admin/index.ts`, วางผ่าน Dashboard, ปิด Verify JWT เพราะโปรเจกต์ใช้ ES256 — ฟังก์ชันตรวจสิทธิ์เอง) · ต้องปิด "Allow new users to sign up"
- เจ้าของวิชา: `exam_subjects.owner_id` (default คนสร้าง, ผู้ดูแลสูงสุดเปลี่ยนได้ในหน้าจัดการข้อสอบ) → `exam_results.owner_id` ตั้งโดย trigger ตามรหัสวิชา · ว่าง = เห็นเฉพาะผู้ดูแลสูงสุด · วิชาฝังในโค้ดเห็นเฉพาะผู้ดูแลสูงสุด
- รหัส admin เดิม (config.js) **เอาออกแล้ว** 30 ธ.ค. 2569 · ลืมรหัสผู้ดูแลสูงสุด → ตั้งใหม่ที่ Supabase → Authentication → Users · รหัสเดิมยังอยู่ในประวัติ git (repo เปิดสาธารณะ) ห้ามนำกลับมาใช้
- **ก้อนที่ 2 (เขียนเสร็จ 30 ธ.ค. 2569 รออัป + รัน SQL)** `migration-phase-h.sql`: RLS ตามสิทธิ์ทุกตาราง (`staff_can(perm)`, `my_room()`, `can_set(key)`), anon ทำได้แค่อ่าน `exam_subjects`/`app_settings` + insert `exam_results`, bucket face-photos เป็น private · **ลำดับ: push โค้ดก่อน แล้วค่อยรัน SQL** (โค้ดใช้ได้ทั้งก่อน/หลัง — fallback เมื่อ error `PGRST202`)
- รูปใบหน้า: `photo_url` ใน DB ยังเป็นรูปแบบ public URL เดิม แต่เปิดไม่ได้ → `signPhotos()` ใน data.jsx แปลงเป็นลิงก์ชั่วคราว 8 ชม. ทุกจุดที่โหลดนักเรียน/การเช็คชื่อ · query ใหม่ที่แสดงรูปต้องผ่าน signPhotos
- RPC: `home_stats(date)` ตัวเลขหน้าหลัก (ทุกคน) · `find_student(code)` ค้นชื่อสำหรับ OMR (ครูที่มีแค่สิทธิ์ exams อ่านตาราง students ไม่ได้)
- เฉลยข้อสอบ + รหัสห้องใน `exam_subjects` ยังอ่านได้โดยไม่ล็อกอิน = งานแยก

## เครื่องอ่านบัตรประชาชน (`idcard-bridge/` + `src/idcard.jsx`)
- ผู้ใช้มีเครื่องอ่าน "Generic EMV Smartcard Reader" (USB VID_2CE3 PID_9563, CCID ใช้ไดรเวอร์ Windows) 2 ตัว: บ้าน + ที่ทำงาน
- เบราว์เซอร์อ่านสมาร์ตการ์ดเองไม่ได้ → โปรแกรมตัวกลาง `idcard-bridge/idcard-bridge.ps1` (PowerShell + C# Add-Type เรียก winscard.dll ไม่ต้องติดตั้งอะไร, HttpListener ไม่ต้อง admin) ที่ `http://127.0.0.1:47811` · `/status` {readers, card} · `/read?photo=1` {prefix, first_name, middle_name, last_name, photo base64}
- APDU บัตรไทย: SELECT `A0 00 00 00 54 48 00 01`, ชื่อไทย offset 0x11 len 0x64 (TIS-620 cp874, `คำนำหน้า#ชื่อ#กลาง#นามสกุล`), รูป 20 ช่วง × 0xFF เริ่ม 0x17B · GET RESPONSE `00 C0 00 01` ถ้า ATR ขึ้นต้น 3B 67 ไม่งั้น `00 C0 00 00`
- **ตั้งใจไม่อ่านเลขบัตร/วันเกิด/ที่อยู่** (PDPA + DB เปิด public) · CORS อนุญาตเฉพาะ origin netlify + localhost:3456 (เช็คฝั่ง server ด้วย) + ตอบ `Access-Control-Allow-Private-Network`
- เปิดใช้: `start.cmd` (ครั้งคราว) หรือ `install-autostart.cmd` (Task Scheduler `FaceAttendance-IDCard` AtLogOn hidden) · คู่มือ `idcard-bridge/อ่านก่อน.txt`
- เว็บ: `useIdCardReader(onCard)` + `<IdCardPanel>` เปิดต่อเครื่องด้วยปุ่ม (localStorage `idcardEnabled`, ไม่ poll ถ้าไม่เปิด — กันเบราว์เซอร์ถามสิทธิ์ local network กับทุกคน) poll /status 1.5 วิ (ออฟไลน์ 5 วิ) เจอบัตรใหม่ → /read อัตโนมัติ
- จัดลำดับคะแนนสอบ → แท็บ "📋 รายงานตัววันสอบ" (`GovCheckin`): เสียบบัตร → จับคู่ชื่อกับแถวในชุด (`govNameKey` ตัดคำนำหน้า นาย/นาง/นางสาว/น.ส./ด.ช./ด.ญ./ว่าที่ร้อยตรี(หญิง)/ดร. + ช่องว่าง/จุด, ตรงกันหรือ endsWith) → แสดงรูปบัตรให้กรรมการเทียบหน้า → ปุ่มยืนยัน (หรือติ๊กยืนยันอัตโนมัติ localStorage `govCheckinAuto`) · เก็บ `row.checkin` (ISO) + `checkin_via` card/manual ใน localStorage เดิม · รูปไม่เก็บ · กรรมการกดรายงานตัวเองได้ · ส่งออก CSV มา/ขาด · ปุ่มพิมพ์ในแท็บนี้ = บัญชีลงลายมือชื่อ (`GovSigninSheet`, เรียงรหัสสอบ)
- แจ้งการใช้ข้อมูล PDPA: `IdCardPanel notice={...}` แสดงกล่อง `IdCardNotice` (วัตถุประสงค์/ข้อมูลที่อ่าน/การจัดเก็บ/ผู้ควบคุมข้อมูล/ทางเลือก) ทุกหน้าที่ใช้เครื่องอ่าน · แท็บรายงานตัวมีปุ่ม "พิมพ์ประกาศแจ้งผู้เข้าสอบ" (`GovCheckinNoticeSheet`, state `checkinPrint`) — ผู้ใช้ขอให้แจ้งจุดประสงค์ชัดเพื่อให้ถูกกฎหมาย (ทดสอบบัตรจริงแล้ว ชื่อ+รูปขึ้น)
- หน้าลงทะเบียนนักเรียน: **ผู้ใช้สั่งเอาเครื่องอ่านบัตรออกแล้ว (16 ธ.ค. 2569)** — ไม่มีปุ่มกรอกจากบัตร/กล่องแจ้ง/รูปจากบัตร (`useIdCardReader(cb, {photo:false})` ยังรองรับถ้าจะใส่กลับ) · มีช่องติ๊ก "ได้รับความยินยอมจากผู้ปกครองแล้ว" ต้องติ๊กก่อนบันทึก (ข้อมูลใบหน้า = ข้อมูลอ่อนไหว PDPA)
- ให้เฉพาะครูที่ล็อกอินดูรูป/ข้อมูลใบหน้าได้ (ผู้ใช้ตกลงแล้ว 30 ธ.ค. 2569 = ก้อนที่ 2 ของบัญชีผู้ใช้) — ต้องปิด bucket face-photos เป็น private + signed URL, column privilege ซ่อน face_descriptors/photo_url จาก anon, เขียน students เฉพาะ authenticated, หน้าเช็คชื่อต้องล็อกอิน, backup.js ต้องล็อกอิน · ลำดับ deploy: push โค้ดก่อนแล้วค่อยรัน SQL

## ระบบสอบ
- Flow: เลือกวิชา → ห้อง → รหัสห้อง → ชื่อ/เลขที่ → สอบ (เต็มจอ, กันคลิกขวา/Ctrl+C/F12, ซ่อนข้อสอบเมื่อ blur/visibility/ออกเต็มจอ แล้วนับ violations)
- กันคำตอบหาย (`src/exam-queue.jsx`): `ExamDraft` สำรองคำตอบลง localStorage `examDrafts:v1` ทุกครั้งที่ตอบ → หน้าเข้าสอบมีการ์ด "ข้อสอบที่ทำค้างไว้" ทำต่อได้ ต้องกรอกเลขที่+รหัสห้อง เวลาเดินต่อจากเดิม หมดเวลาแล้ว = ส่งคำตอบที่สำรองไว้ · `ExamQueue` เก็บลง `examOutbox:v1` ก่อนส่งเสมอ ส่งซ้ำเอง 5–60 วิ + ตอนเน็ตกลับ + ตอนเปิดเว็บใหม่ · id แถวสร้างตั้งแต่เริ่มสอบ (`examUuid`) ส่งซ้ำไม่เกิดแถวซ้ำ (23505 = สำเร็จแล้ว) · ส่งซ้ำใช้ `submitted_at` เวลาที่กดส่งจริง · `ExamQueueBanner` แถบเตือนทุกหน้า · ทั้งสองอย่างเก็บในเครื่องไม่เกิน 24 ชม. แล้วลบ (`EXAM_KEEP_MS`, ผู้ใช้กำหนด)
- สลับข้อ/สลับตัวเลือก (`src/exam-shuffle.jsx`): ครูติ๊กต่อวิชาในหน้าจัดการข้อสอบ (บันทึกทันที, ค่าเริ่มต้นปิด) เก็บใน `app_settings` คีย์ `exam_shuffle:<id วิชา>` = `{q,c}` (ใช้ได้ทั้งวิชาฝังในโค้ดและ DB, ไม่ต้องใช้ SQL) · สลับแค่การแสดงผล — `answers` ยังเก็บด้วยเลขข้อ/ตัวอักษรเดิม การตรวจและผลสอบจึงไม่ต้องแก้ · ลำดับของแต่ละคนอยู่ใน draft `order` (ทำต่อได้ลำดับเดิม) · ปรนัย/อัตนัยไม่ปนกัน, "ถูกทุกข้อ" อยู่ที่เดิม (`EXAM_PIN_RE`), "ข้อ ก และ ข" ไม่สลับตัวเลือก (`EXAM_REF_RE`), โจทย์อ้างข้ออื่นเตือนตอนเปิด (`EXAM_LINK_RE`) · ข้อสอบกระดาษ/OMR ไม่สลับ
- ตั้งเวลาเข้าสอบ (`src/exam-window.jsx`): ปุ่ม ⏰ ต่อวิชาในหน้าจัดการข้อสอบ **แยกแต่ละห้อง** เก็บใน `app_settings` คีย์ `exam_window:<id วิชา>` = `{ห้อง: {open, close}}` ISO (ไม่ต้องใช้ SQL, ห้องที่ไม่มี = เข้าได้ตลอด, เปลี่ยนชื่อห้องต้องตั้งเวลาใหม่) · **เวลาปิด = ปิดแค่ประตูทางเข้า** คนที่เริ่มแล้วทำต่อ/กลับมาทำต่อได้จนครบเวลา (ผู้ใช้เลือก) · ใช้เวลาเซิร์ฟเวอร์จาก header Date (`ExamClock`) ไม่ใช้นาฬิกาเครื่อง · เช็คตอนเลือกห้อง/ใส่รหัส/กดเริ่มสอบ · หน้านักเรียนอ่านเวลาที่ครูแก้ใหม่ทุก 30 วิ · กันฝั่ง client เท่านั้น
- วิชาที่แสดง = builtin + `exam_subjects` จาก DB
- คำถาม: `{q, type:"choice", options:{A..D}, answer}` หรือ `{q, type:"text", points, length:"short"|"long", modelAnswer}` (ไม่มี type = choice)
- Parser รองรับ 3 รูปแบบ: `A.`+`Answer: C` / `ก.`+เฉลยรวมท้ายไฟล์ `ข้อ 1. ตอบ ค` / `ก.`+`เฉลย: ข.` ใต้ข้อ · อัตนัย `[อัตนัย 10]` `[อัตนัยยาว 15]` + `แนวคำตอบ:`
- คะแนน: ปรนัย 1/ข้อ อัตโนมัติ; มีอัตนัย → `needs_grading=true, graded=false`; ครูตรวจในหน้าผลสอบ (ปุ่ม 📝 ตรวจ) → `score = auto_score + Σmanual_scores`
- ไฟล์ตัวอย่างให้ครูดาวน์โหลด: `assets/exam-template.docx` (สร้างด้วย npm `docx` ใน scratchpad)
- ระบบทั้งหมดใช้ 4 ตัวเลือก (A–D / ก–ง) — ผู้ใช้ตัดสินใจแล้วว่าไม่เพิ่ม จ

## กระดาษคำตอบ OMR (`src/screens-omr.jsx`, เมนู "กระดาษคำตอบ" key `omr`, admin)
- ก้อน 1 เสร็จ: พิมพ์กระดาษ A4 (SVG หน่วย มม.) ก–ง, เลขประจำตัว 5 หลัก (= `students.student_code`), สูงสุด 100 ข้อ (4 คอลัมน์×25), ข้ออัตนัยแสดงเป็นป้าย ไม่มีวงกลม
- `OMR_LAYOUT` คือพิกัดกลางที่หน้าสแกนต้องใช้ร่วม — **ห้ามเปลี่ยนตำแหน่งหลังครูพิมพ์ไปใช้แล้ว** (มุมดำ 4 มุม center (15,15)(195,15)(15,282)(195,282))
- ก้อน 2 เสร็จ: แท็บ "สแกนตรวจ" (`OmrScanner`) กล้องหลังมือถือ ถ่ายอัตโนมัติเมื่อเจอ 4 มุมนิ่ง 3 เฟรม + ปุ่มเลือกรูป · ตัวอ่าน `src/omr-reader.js` (`OmrReader`, JS ล้วน ไม่มีไลบรารี): adaptive threshold → connected components → ก้อนทึบ (Ixx+Iyy)/A²≈0.167 + มีกระดาษขาวล้อมรอบ → ลองทุกชุด 4 มุม เลือกชุดที่เส้นขอบวงกลมตรงตำแหน่งที่สุด (`fitScore`; เคยเลือกตามขนาดแล้วพลาดเพราะคีย์บอร์ดเป็นฉากหลัง) → homography → สัดส่วนพิกเซลเข้มในวงกลมเทียบสีกระดาษรอบๆ · ตรวจกลับหัวจากหัวกระดาษ · ตัดสินฝนแบบ "เทียบกันเองในแถว" (ความเข้มเทียบวงที่จางสุดในข้อ) ทนเงา/แสงน้อย — เกณฑ์ `FILLED/FAINT/ALL_DARK` · ปุ่ม "บันทึกรูป" ให้ผู้ใช้ส่งภาพจริงมาทดสอบ · ทดสอบด้วยภาพจำลอง (หมุน/เบลอ/ดินสอจาง/กลับหัว) ผ่านหมด — ยังไม่ได้ทดสอบกับกล้องจริง
- ค้นนักเรียนจากเลขประจำตัวด้วย `DB.getStudentByCode` (ไม่ดึง face_descriptors)
- พิมพ์ข้อสอบ (`ExamBooklet`, ไม่มีเฉลย, ตัวเลือก ก–ง, ตัวเลือกสั้นจัดหลายคอลัมน์) — การพิมพ์ใช้ `.print-root` (portal ลูกของ body) + `@page` ตั้งตอนกดพิมพ์ (`PAGE_CSS`: กระดาษคำตอบ margin 0, ข้อสอบ margin 15mm + เลขหน้า)
- ก้อน 3 เสร็จ: ปุ่ม "บันทึกคะแนน" → `exam_results` รูปแบบเดียวกับสอบออนไลน์ (answers = {index: "A".."D"}, violations 0) · กันซ้ำด้วย `DB.findExamResult` (วิชา+ห้อง+เลขที่+ชื่อ+ปี) → ถามแล้ว update ทับ · มีอัตนัย → needs_grading ให้ครูกรอกในหน้าผลสอบ · ไม่ต้องใช้ SQL ใหม่

## วิธีทำงาน / Deploy (สำคัญ)
1. แก้โค้ด → ทดสอบใน Browser pane (preview server ชื่อ `face-attendance`, config อยู่ที่ `../ระบบแจ้งซ่อม/.claude/launch.json`, port 3456)
2. **ถ้าโค้ดใช้คอลัมน์/ตาราง/policy ใหม่: ให้ผู้ใช้รัน SQL ใน Supabase SQL Editor ก่อน แล้วค่อย push** ไม่งั้นเว็บจริงพังช่วงรอ (เคยเกิดมาแล้ว) เขียน SQL แบบรันซ้ำได้ (`IF NOT EXISTS`, `DROP POLICY IF EXISTS`)
3. ทุก operation ใหม่ต้องมี RLS policy (เคยลืม UPDATE ของ exam_results → `.single()` error "Cannot coerce...")
4. commit แล้ว push ด้วย **Bash** (`git push` ใน PowerShell ขอ credential ไม่ได้) → Netlify deploy เอง → บอกผู้ใช้กด Ctrl+Shift+R
5. ทดสอบกับ DB จริงได้ผ่าน `javascript_tool` (เรียก `DB.*`) — ใช้ข้อมูลทดสอบชื่อขึ้นต้น `__` แล้วลบทิ้งเสมอ ห้ามแตะข้อมูลนักเรียนจริง

## เทคนิคทดสอบใน Browser pane
- หน้าที่ต้องล็อกอิน: จำลอง `Staff.signIn = async () => ({user_id, username, full_name, role:'super', perms:[], active:true})` แล้วกดล็อกอินในหน้าเว็บ (รหัสจริงให้ผู้ใช้กรอกเอง)
- ตั้งค่า input/select ด้วย native value setter + dispatch `input`/`change` (date input ต้อง `change`)
- `window.confirm = () => true` ก่อนกดส่งข้อสอบ
- Browser pane บล็อกกล้องและ fullscreen — ทดสอบกล้องจริงไม่ได้ (ได้แค่ path ของ error)

## Superpowers plugin
- ติดตั้งไว้แล้ว แต่ผู้ใช้สั่ง **"ตอนนี้ยังไม่ใช้"** (27 ธ.ค. 2569) — อย่าเรียก skill `superpowers:*` จนกว่าผู้ใช้จะบอก

## บทเรียน / จุดที่เคยพลาด
- อย่า `Promise.all` ข้อมูลหลักกับข้อมูลเสริม — ถ้าเสริมพัง ข้อมูลหลักหายจากจอ (ผลสอบเคย "หาย")
- `answersRef` ต้องอัปเดตพร้อม state ทันที (`selectAnswer`) ไม่งั้นส่งเร็วได้ 0 คะแนน
- `confirm()` ทำให้ window blur → ต้อง `confirmSafe` (suppressViolationRef) ไม่งั้นนับทุจริตผิด
- เช็คชื่อ: lock id ก่อน await บันทึก (กันบันทึกซ้ำ) + ต้องเจอหน้าเดิม 3 เฟรมติด
- กล้อง: `useCamera` ไล่ลองกล้องทุกตัว + error ไทยพร้อมข้อมูลวินิจฉัย `[ตรวจพบกล้อง N ตัว · รหัส: ...]`
  เคสจริง: Chrome เครื่องครูเห็นกล้อง 0 ตัว (เว็บทดสอบ Google ก็พัง) แต่ Edge ใช้ได้ — กล้อง USB "GENERAL WEBCAM" ใช้ได้ทีละโปรแกรม ปัญหาเป็นของเครื่อง ไม่ใช่โค้ด
- ผู้ใช้ถามว่า "เผลอแก้โค้ดรึเปล่า" → ตอบด้วยหลักฐาน (`git diff` ระหว่างเวอร์ชัน) ไม่ใช่แค่ยืนยันปากเปล่า

## วิธีทำงานกับผู้ใช้ (ที่ชอบ)
- ตอบเป็นภาษาไทย อธิบายให้คนไม่ใช่โปรแกรมเมอร์ทำตามได้ (บอกเมนู/ปุ่มทีละขั้น)
- ผู้ใช้ใช้ Claude Pro และระวังโควตา — งานใหญ่ให้ประเมินขนาดก่อน แบ่งเป็นก้อนที่ commit/deploy ได้ทีละก้อน
- ทดสอบจริงก่อนบอกว่าเสร็จ แล้ว commit + push ทุกครั้ง (ข้อความ commit ภาษาไทย ลงท้าย Co-Authored-By)
- SQL ให้ผู้ใช้รันเองใน Supabase (Claude รันไม่ได้) — ส่งเป็นบล็อกพร้อมคัดลอก

## Hooks อัตโนมัติ (`.claude/settings.json` + `scripts/`)
- SessionStart → `scripts/session-start.js`: `git pull --ff-only` ทุกครั้งที่เปิดเซสชัน (ถ้าพลาด ต้องแจ้งผู้ใช้ก่อนแก้โค้ด)
- PreToolUse Bash|PowerShell → `scripts/pre-push-check.js` (ทำงานเฉพาะคำสั่งที่มี `git push`): parse `src/*.js(x)` ด้วย @babel/parser (ติดตั้งเองครั้งแรกใน `scripts/.tools`, gitignored) ผิด = block · มีไฟล์ `.sql` ใน `@{u}..HEAD` = ถามผู้ใช้ว่ารัน SQL แล้วหรือยัง
- SQL ที่ให้ผู้ใช้รัน ควรบันทึกเป็นไฟล์ `migration-*.sql` ใน repo เสมอ เพื่อให้ hook ตรวจเจอ

## สำรองข้อมูล (`scripts/backup.js`)
- **ต้องล็อกอินผู้ดูแลสูงสุด**: ดับเบิลคลิก `scripts/ตั้งค่าสำรองข้อมูล.cmd` ครั้งเดียวต่อเครื่อง (เก็บ DPAPI ที่ `~/.face-attendance/backup-login.xml`) · เปลี่ยนรหัสบัญชีนั้นแล้วต้องตั้งใหม่ · ล้มเหลว = มีไฟล์ `สำรองไม่สำเร็จ.txt` ในโฟลเดอร์สำรอง · เครื่องโรงเรียนก็ต้องทำ
- ดึงทุกตาราง (แบ่งหน้า 1000 แถว) + รูปใน bucket `face-photos` (Supabase URL/key จาก `src/config.js`) → `~/Documents/face-attendance-backups/YYYY-MM-DD/{json,csv,photos}` + `สรุป.txt` · เก็บ 12 ชุดล่าสุด · json ครบ (มี face_descriptors ใช้กู้คืน), csv ไม่มีข้อมูลใบหน้า
- ถ้ามี Google Drive for desktop (`G:\My Drive` / `G:\ไดรฟ์ของฉัน`) เขียนซ้ำที่ `<Drive>/face-attendance-backups` ด้วย
- Windows Task Scheduler `FaceAttendance-Backup` ศุกร์ 16:30 (StartWhenAvailable) → log `~/Documents/face-attendance-backups/backup-log.txt` — ตั้งไว้เฉพาะเครื่องที่บ้าน (เครื่องโรงเรียนยังไม่ได้ตั้ง)
- Supabase ฟรี: DB 500MB, storage 1GB, egress 5GB/เดือน, 2 โปรเจกต์, **พักเมื่อไม่ใช้ 1 สัปดาห์, ไม่มี backup** — การสำรองรายสัปดาห์ช่วยกันพักด้วย

## ตั้งค่าเครื่องใหม่ (เช่น เครื่องที่บ้าน)
1. ติดตั้ง Git + Node.js และ Claude (ล็อกอินบัญชีเดิม)
2. `git clone https://github.com/rpg60tanakon-source/face-attendance-rp60.git` แล้วเปิดโฟลเดอร์นี้ใน Claude Code
3. preview: `.claude/launch.json` ในโฟลเดอร์นี้ (`npx serve -l 3456 .`) ชื่อ `face-attendance`
4. push ครั้งแรกจะขอล็อกอิน GitHub (บัญชี rpg60tanakon-source)

## ⚠️ โควตา Netlify (อ่านก่อน push ทุกครั้ง)
- ทีม Netlify อยู่แพ็กเกจ Free แบบเครดิต: 300 เครดิต/รอบ, **deploy production ครั้งละ 15 เครดิต** (เต็มที่ 20 ครั้ง/รอบ), เครดิตหมด = เว็บหยุดทั้งเว็บจนรอบใหม่
- รอบบิลรีเซ็ตทุกวันที่ 17 · รอบ 17 ต.ค.–16 พ.ย. deploy 15 ครั้งเกือบหมด (226/300) · รอบ 17 พ.ย.–16 ธ.ค.: 14 ธ.ค. เหลือราว 224 เครดิต · รอบ 17 พ.ย.–16 ธ.ค. (ต่อ): deploy 16 ธ.ค. 2 ครั้ง (เครื่องอ่านบัตร+ลาออก+ยินยอม / นำเข้ารายชื่อ+รหัสสอบ 01001) → ประมาณเหลือ ~194 เครดิต ก่อนรีเซ็ต 17 ธ.ค. (ประมาณการ ไม่รวม bandwidth) · รอบ 17 ธ.ค.–16 ม.ค.: deploy 20 ธ.ค. 2 ครั้ง + 27 ธ.ค. 1 ครั้ง + 30 ธ.ค. 2 ครั้ง → เหลือราว 225 · ผู้ใช้ดูยอดได้ที่ app.netlify.com → Usage
- **กติกา: รวมงานแล้ว push ทีเดียว** (เช็คเครดิตกับผู้ใช้ก่อนถ้าเดือนนั้น deploy บ่อย) · commit ที่แก้แค่เอกสาร/สคริปต์ใส่ `[skip netlify]` ในข้อความ commit ล่าสุดของการ push (ใช้ได้จริง — ไฟล์บนเว็บไม่เปลี่ยน)
- ผู้ใช้ตัดสินใจ: ยังไม่จ่ายเงิน · ถ้าจำเป็นค่อยอัปเกรด Personal $9/เดือน (1,000 เครดิต)

## 📦 รายการรออัปขึ้นเว็บ (ผู้ใช้จะสั่งอัปทีเดียว — ห้าม push จนกว่าผู้ใช้สั่ง)
- งานที่รออัปอยู่ใน **branch `pending`** บน GitHub (ไม่ใช่ main → Netlify ไม่ deploy) ดูด้วย `git log origin/main..origin/pending`
- เครื่องใหม่: `git fetch` แล้ว `git checkout pending` ทำงานต่อบน pending แล้ว push เข้า pending ได้ (commit ใส่ `[skip netlify]` กันพลาด)
- ตอนผู้ใช้สั่งอัป: รัน SQL ที่ค้าง → `git checkout main && git pull && git merge --ff-only pending && git push` → ลบ branch: `git push origin --delete pending` และ `git branch -d pending`
- (ตอนนี้ไม่มีงานรออัป — งานใหม่ให้สร้าง branch `pending` จาก main)
- อัปครั้งล่าสุด 30 ธ.ค. 2569 รอบที่ 2: โค้ดก้อนที่ 2 (รูปเป็นลิงก์ชั่วคราว, backup ล็อกอิน) — ต้องรัน `migration-phase-h.sql` หลังอัป
- อัปก่อนหน้า 30 ธ.ค. 2569: บัญชีผู้ใช้ก้อนที่ 1, เอารหัส admin เดิมออก, ตั้งเวลาเข้าสอบแยกห้อง, หน้าต่างกรอกข้อมูลไม่ปิดเอง (branch `pending` ลบแล้ว)
- อัปก่อนหน้า 27 ธ.ค. 2569: สลับข้อ/สลับตัวเลือกในระบบสอบออนไลน์ (branch `pending` ลบแล้ว)
- อัปก่อนหน้า 20 ธ.ค. 2569 รอบที่ 2: กันคำตอบข้อสอบหาย (สำรอง/ทำต่อ/ส่งซ้ำอัตโนมัติ เก็บ 24 ชม.), หน้าหลักไม่โหลดโมเดลใบหน้า
- อัปก่อนหน้า 20 ธ.ค. 2569 รอบที่ 1: สุ่มนักเรียน (เมนู + ปุ่มในรายงาน), หน้ารายงานการเข้าเรียน + เมนูสุ่มนักเรียนต้องล็อกอินผู้ดูแล
- อัปก่อนหน้า 16 ธ.ค. 2569 รอบที่ 2: นำเข้ารายชื่อผู้เข้าสอบ, หมวดเมนูการสอบแข่งขัน, รหัสสอบ 01001 (จัดลำดับ+หน้าเข้าสอบ, phase F) · รอบที่ 1: นักเรียนคาดว่าจะลาออก, ช่องติ๊กยินยอมผู้ปกครอง, รายงานตัววันสอบด้วยบัตรประชาชน · branch `pending` ลบแล้ว — งานรออัปครั้งหน้าให้สร้าง `pending` ใหม่จาก main
- ก่อนอัป: เช็คว่ายังมีอะไรเพิ่มในรายการนี้ → ยืนยัน SQL → push ครั้งเดียว (15 เครดิต) → ลบรายการที่อัปแล้วออกจากหัวข้อนี้

## งานค้าง / ไอเดียถัดไป
- (ทำแล้ว ธ.ค. 2569) `DB._all` แบ่งหน้าเกิน 1000 แถว (ผลสอบ/รายงาน/getYears) · ผลสอบโหลดตามปี + คำตอบรายข้อโหลดตอนเปิดดู (`getExamResult`) · ป้าย "สอบครั้งที่ N" (วิชา+ห้อง+เลขที่+ชื่อ normalize ด.ช./ด.ญ./น.ส.) + คอลัมน์ CSV · หน้าเข้าสอบโหลดรายการเบา `getExamSubjectList` + ข้อสอบเฉพาะวิชาที่เลือก `getExamSubject` · หน้ารายชื่อ `getStudentsForList` (face_count) · OMR: ไม่พบเลขประจำตัว → ครูพิมพ์ชื่อ/ห้อง/เลขที่เองได้
- สอบออนไลน์: นักเรียนพิมพ์ รหัสห้อง + ชื่อ + เลขที่ เอง (ไม่ผูกกับตาราง students, ไม่กันสอบซ้ำ — ผู้ใช้เลือกให้ติดป้ายสอบครั้งที่ N แทนการกัน)
- ผู้ใช้กำลังพิจารณาขยายเป็นนักเรียนมัธยมทั้งหมด 688 คน 23 ห้อง (มีไฟล์ Excel รายชื่อในเครื่องบ้าน, ในระบบตรงกัน 175 คน ยังไม่ลง 513, มี 16 คนในระบบที่ไม่อยู่ใน Excel รวมนักเรียนทดสอบ) · แนวโน้มใช้เฉพาะการสอบ — รอผู้ใช้ตอบว่า กระดาษ/ออนไลน์/ทั้งสอง · ถ้าสอบกระดาษต้องทำระบบนำเข้ารายชื่อจาก Excel · ก่อนใช้สอบจริงควรปิดเฉลยรั่ว (`exam_subjects` เปิด public) · สอบกลางภาค/ปลายภาคต้องตั้งรหัสวิชาแยก ไม่งั้น `findExamResult` จะถามบันทึกทับ
- **ตอนเปิดเทอม ผู้ใช้จะให้ตั้งสำรองข้อมูลที่เครื่องโรงเรียน**: สร้าง Task Scheduler `FaceAttendance-Backup` แบบเดียวกับเครื่องบ้าน (ศุกร์ 16:30, StartWhenAvailable, `cmd /c chcp 65001 & node scripts\backup.js >> backup-log.txt`) ด้วย `Register-ScheduledTask` แล้ว `Start-ScheduledTask` ทดสอบ 1 รอบ · ถามก่อนว่าเครื่องนั้นมี Google Drive for desktop ไหม
- Google Drive for desktop ที่เครื่องบ้าน: ผู้ใช้ยังไม่ได้ติดตั้ง — ติดตั้งแล้วให้รัน backup 1 รอบเช็คว่าขึ้น Drive
- ข้อมูลทดสอบที่ยังอยู่: นักเรียนห้อง `ม.999/999` (1 คน), ผลสอบชื่อ `ทดสอบ` (1 รายการ) — ให้ผู้ใช้ตัดสินใจลบ
- (แก้แล้ว) หน้าเช็คชื่อโหลดรายชื่อแบบเบา `DB.getStudentsLight` + ข้อมูลใบหน้าเฉพาะห้องที่เลือก, จำห้องล่าสุดใน localStorage `attendanceRoom` — เลือก "ทุกห้อง" ยังโหลดทุกคน
- ไอเดีย: ผู้ใช้อยากฝึกรันเว็บนี้เองบน mini PC (Windows, เน็ตโรงเรียน, เปิดด้วย IP) แล้วอาจย้ายไป NAS DS920+ · ฐานข้อมูลยังอยู่ Supabase · http://IP ใช้กล้องไม่ได้ (ต้อง HTTPS หรือ localhost) · ยังไม่ได้เริ่มทำ `server.js`
- เฉลยข้อสอบอยู่ฝั่ง client (เปิด source เห็นได้) — ถ้าต้องการความปลอดภัยจริงต้องตรวจฝั่ง server (Edge Function)
- หน้าต่าง `Modal` ที่มีช่องกรอก ปิดได้เฉพาะปุ่ม ✕/ยกเลิก (คลิกพื้นหลังไม่ปิด) · `sticky` = บังคับแบบเดียวกันกับหน้าต่างที่ไม่มีช่องกรอก
