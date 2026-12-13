-- Phase D: โหมดสอบแบบไม่แจ้งคะแนน + คอลัมน์นับจำนวน (ให้หน้าเว็บโหลดรายการได้เบาลง)
-- รันซ้ำได้ ไม่กระทบข้อมูลเดิม

-- 1) ตั้งค่าต่อวิชา: ไม่แสดงคะแนนให้นักเรียนหลังส่งข้อสอบ (ค่าเริ่มต้น = แสดงตามเดิม)
ALTER TABLE exam_subjects ADD COLUMN IF NOT EXISTS hide_score BOOLEAN NOT NULL DEFAULT false;

-- 2) จำนวนข้อของแต่ละวิชา (คำนวณเองอัตโนมัติ) — หน้าเข้าสอบไม่ต้องโหลดข้อสอบทุกวิชามานับ
ALTER TABLE exam_subjects ADD COLUMN IF NOT EXISTS question_count INTEGER
  GENERATED ALWAYS AS (CASE WHEN jsonb_typeof(questions) = 'array' THEN jsonb_array_length(questions) ELSE 0 END) STORED;

-- 3) จำนวนรูปใบหน้าของนักเรียน (คำนวณเองอัตโนมัติ) — หน้ารายชื่อไม่ต้องโหลดข้อมูลใบหน้า (~13KB/คน)
ALTER TABLE students ADD COLUMN IF NOT EXISTS face_count INTEGER
  GENERATED ALWAYS AS (CASE WHEN jsonb_typeof(face_descriptors) = 'array' THEN jsonb_array_length(face_descriptors) ELSE 0 END) STORED;
