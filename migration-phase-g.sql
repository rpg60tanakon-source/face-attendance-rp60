-- ============================================================
-- เฟส G (ก้อนที่ 1): บัญชีผู้ใช้ + สิทธิ์ (ผู้ดูแลสูงสุด / ครู / หัวหน้าห้อง)
-- ก่อนรัน: สร้างบัญชีแรกใน Authentication → Users → Add user
--          อีเมลลงท้าย @rp60.invalid (ชื่อหน้า @ = ชื่อผู้ใช้) และติ๊ก Auto Confirm
-- รันใน Supabase → SQL Editor (รันซ้ำได้ ไม่ทำลายข้อมูลเดิม)
-- ============================================================

-- 1) ตารางผู้ใช้
CREATE TABLE IF NOT EXISTS staff (
  user_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username   TEXT NOT NULL UNIQUE,
  full_name  TEXT NOT NULL,
  role       TEXT NOT NULL CHECK (role IN ('super', 'teacher', 'monitor')),
  perms      TEXT[] NOT NULL DEFAULT '{}',   -- ใช้กับครู: attendance, students, exams, results, gov
  room       TEXT,                           -- ใช้กับหัวหน้าห้อง
  active     BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (role <> 'monitor' OR COALESCE(room, '') <> '')
);

-- 2) ใครอ่านได้: ตัวเอง หรือผู้ดูแลสูงสุด · เพิ่ม/แก้ ทำผ่านฟังก์ชัน staff-admin เท่านั้น (ไม่มี policy เขียน)
CREATE OR REPLACE FUNCTION is_super() RETURNS BOOLEAN
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT EXISTS (SELECT 1 FROM public.staff WHERE user_id = auth.uid() AND role = 'super' AND active) $$;

ALTER TABLE staff ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff read own or super" ON staff;
CREATE POLICY "Staff read own or super" ON staff FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR is_super());
REVOKE ALL ON staff FROM anon, authenticated;
GRANT SELECT ON staff TO authenticated;
GRANT ALL ON staff TO service_role;

-- 3) ต้องเหลือผู้ดูแลสูงสุดที่ใช้งานได้อย่างน้อย 1 คนเสมอ
CREATE OR REPLACE FUNCTION staff_keep_super() RETURNS TRIGGER
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.role = 'super' AND OLD.active
     AND (TG_OP = 'DELETE' OR NEW.role <> 'super' OR NOT NEW.active) THEN
    PERFORM pg_advisory_xact_lock(600060);
    IF NOT EXISTS (SELECT 1 FROM public.staff WHERE role = 'super' AND active AND user_id <> OLD.user_id) THEN
      RAISE EXCEPTION 'LAST_SUPER';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS staff_keep_super ON staff;
CREATE TRIGGER staff_keep_super BEFORE UPDATE OR DELETE ON staff
  FOR EACH ROW EXECUTE FUNCTION staff_keep_super();

-- 4) เจ้าของวิชาสอบ + ผลสอบ (ว่าง = เห็นเฉพาะผู้ดูแลสูงสุด)
ALTER TABLE exam_subjects ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES staff(user_id) ON DELETE SET NULL;
ALTER TABLE exam_results  ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES staff(user_id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_exam_results_owner ON exam_results(owner_id);

-- เพิ่มวิชาใหม่ → เจ้าของคือคนที่ล็อกอินอยู่
CREATE OR REPLACE FUNCTION exam_subject_owner() RETURNS TRIGGER
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.owner_id IS NULL THEN
    NEW.owner_id := (SELECT user_id FROM public.staff WHERE user_id = auth.uid());
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS exam_subject_owner ON exam_subjects;
CREATE TRIGGER exam_subject_owner BEFORE INSERT ON exam_subjects
  FOR EACH ROW EXECUTE FUNCTION exam_subject_owner();

-- ส่งผลสอบ → เจ้าของตามวิชา (นักเรียนกำหนดเองไม่ได้)
CREATE OR REPLACE FUNCTION exam_result_owner() RETURNS TRIGGER
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  NEW.owner_id := (SELECT owner_id FROM public.exam_subjects WHERE code = NEW.subject_code);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS exam_result_owner ON exam_results;
CREATE TRIGGER exam_result_owner BEFORE INSERT ON exam_results
  FOR EACH ROW EXECUTE FUNCTION exam_result_owner();

-- เปลี่ยนเจ้าของวิชา → ผลสอบของวิชานั้นย้ายตาม
CREATE OR REPLACE FUNCTION exam_owner_changed() RETURNS TRIGGER
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.exam_results SET owner_id = NEW.owner_id WHERE subject_code IN (OLD.code, NEW.code);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS exam_owner_changed ON exam_subjects;
CREATE TRIGGER exam_owner_changed AFTER UPDATE OF owner_id ON exam_subjects
  FOR EACH ROW WHEN (OLD.owner_id IS DISTINCT FROM NEW.owner_id) EXECUTE FUNCTION exam_owner_changed();

-- 5) บัญชีแรก = ผู้ดูแลสูงสุด (ทำเฉพาะตอนที่ยังไม่มีผู้ใช้เลย)
INSERT INTO staff (user_id, username, full_name, role)
SELECT id, split_part(email, '@', 1), 'ผู้ดูแลสูงสุด', 'super'
FROM auth.users
WHERE email LIKE '%@rp60.invalid' AND NOT EXISTS (SELECT 1 FROM staff)
ORDER BY created_at LIMIT 1;

-- ต้องเห็น 1 แถว role = super · ถ้าว่าง แปลว่ายังไม่ได้สร้างบัญชีแรก ให้สร้างแล้วรันไฟล์นี้ซ้ำ
SELECT username, full_name, role, active FROM staff ORDER BY created_at;
