-- ============================================================
-- เฟส H (ก้อนที่ 2): ล็อกฐานข้อมูลตามสิทธิ์ของแต่ละบัญชี
-- ก่อนรัน: ต้องอัปโค้ดใหม่ขึ้นเว็บก่อน (เว็บใหม่ใช้ได้ทั้งก่อนและหลังรัน)
-- รันใน Supabase → SQL Editor (รันซ้ำได้ ไม่ลบข้อมูลนักเรียน/ผลสอบ/รูป)
-- ============================================================
BEGIN;

-- 1) ตัวช่วยตรวจสิทธิ์ของคนที่ล็อกอินอยู่ (บัญชีที่ถูกปิด = ไม่มีสิทธิ์)
CREATE OR REPLACE FUNCTION staff_can(p TEXT) RETURNS BOOLEAN
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.staff WHERE user_id = auth.uid() AND active
    AND (role = 'super' OR (role = 'teacher' AND p = ANY (perms)))) $$;
CREATE OR REPLACE FUNCTION is_staff() RETURNS BOOLEAN
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.staff WHERE user_id = auth.uid() AND active) $$;
-- ห้องของหัวหน้าห้อง (คนอื่น = ว่าง)
CREATE OR REPLACE FUNCTION my_room() RETURNS TEXT
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT room FROM public.staff WHERE user_id = auth.uid() AND active AND role = 'monitor' $$;

-- 2) ยอดรวมในหน้าหลัก (ทุกคนเห็นแค่ตัวเลข ไม่เห็นรายชื่อ)
CREATE OR REPLACE FUNCTION home_stats(p_date DATE) RETURNS JSON
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT json_build_object(
    'students', (SELECT count(*) FROM public.students),
    'subjects', (SELECT count(*) FROM public.subjects),
    'today',    (SELECT count(*) FROM public.attendance WHERE check_date = p_date)) $$;
GRANT EXECUTE ON FUNCTION home_stats(DATE) TO anon, authenticated;

-- 3) ค้นชื่อจากเลขประจำตัว ตอนสแกนกระดาษคำตอบ (ครูที่มีแค่สิทธิ์ข้อสอบ ไม่ต้องเห็นรูป/ใบหน้า)
CREATE OR REPLACE FUNCTION find_student(p_code TEXT)
  RETURNS TABLE (id UUID, student_code TEXT, prefix TEXT, first_name TEXT, last_name TEXT, room TEXT, number INTEGER)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.id, s.student_code::text, s.prefix::text, s.first_name::text, s.last_name::text, s.room::text, s.number
  FROM public.students s
  WHERE s.student_code = p_code
    AND (public.staff_can('exams') OR public.staff_can('students') OR public.staff_can('attendance')) $$;
REVOKE EXECUTE ON FUNCTION find_student(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION find_student(TEXT) TO authenticated;

-- 4) ลบสิทธิ์เดิมที่เปิดให้ทุกคน (ลบทุก policy ของตารางเหล่านี้ แล้วสร้างใหม่ด้านล่าง)
DO $$
DECLARE p RECORD;
BEGIN
  FOR p IN SELECT policyname, schemaname, tablename FROM pg_policies
    WHERE (schemaname = 'public' AND tablename IN ('students','subjects','attendance','exam_results','exam_subjects','app_settings'))
       OR (schemaname = 'storage' AND tablename = 'objects'
           AND COALESCE(qual, '') || COALESCE(with_check, '') LIKE '%face-photos%')
  LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
  END LOOP;
END $$;

ALTER TABLE students      ENABLE ROW LEVEL SECURITY;
ALTER TABLE subjects      ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance    ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_results  ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings  ENABLE ROW LEVEL SECURITY;

-- คนที่ไม่ได้ล็อกอิน (นักเรียนเข้าสอบ): อ่านข้อสอบ+ตั้งค่า และส่งคำตอบได้เท่านั้น
REVOKE ALL ON students, subjects, attendance, exam_results, exam_subjects, app_settings FROM anon;
GRANT SELECT ON exam_subjects, app_settings TO anon;
GRANT INSERT ON exam_results TO anon;
REVOKE ALL ON students, subjects, attendance, exam_results, exam_subjects, app_settings FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON students, subjects, attendance, exam_results, exam_subjects, app_settings TO authenticated;

-- 5) นักเรียน: ครูที่มีสิทธิ์เช็คชื่อ/นักเรียนเห็นทุกห้อง · หัวหน้าห้องเห็นห้องตัวเอง · แก้ได้เฉพาะสิทธิ์นักเรียน
CREATE POLICY "students read" ON students FOR SELECT TO authenticated USING (
  (SELECT staff_can('attendance')) OR (SELECT staff_can('students')) OR room = (SELECT my_room()));
CREATE POLICY "students insert" ON students FOR INSERT TO authenticated WITH CHECK ((SELECT staff_can('students')));
CREATE POLICY "students update" ON students FOR UPDATE TO authenticated
  USING ((SELECT staff_can('students'))) WITH CHECK ((SELECT staff_can('students')));
CREATE POLICY "students delete" ON students FOR DELETE TO authenticated USING ((SELECT staff_can('students')));

-- 6) รายวิชาเช็คชื่อ
CREATE POLICY "subjects read" ON subjects FOR SELECT TO authenticated USING ((SELECT is_staff()));
CREATE POLICY "subjects insert" ON subjects FOR INSERT TO authenticated WITH CHECK ((SELECT staff_can('students')));
CREATE POLICY "subjects update" ON subjects FOR UPDATE TO authenticated
  USING ((SELECT staff_can('students'))) WITH CHECK ((SELECT staff_can('students')));
CREATE POLICY "subjects delete" ON subjects FOR DELETE TO authenticated USING ((SELECT staff_can('students')));

-- 7) การเช็คชื่อ: หัวหน้าห้องบันทึก/เห็นเฉพาะนักเรียนห้องตัวเอง ลบไม่ได้
CREATE POLICY "attendance read" ON attendance FOR SELECT TO authenticated USING (
  (SELECT staff_can('attendance'))
  OR student_id IN (SELECT s.id FROM students s WHERE s.room = (SELECT my_room())));
CREATE POLICY "attendance insert" ON attendance FOR INSERT TO authenticated WITH CHECK (
  (SELECT staff_can('attendance'))
  OR (room = (SELECT my_room()) AND student_id IN (SELECT s.id FROM students s WHERE s.room = (SELECT my_room()))));
CREATE POLICY "attendance update" ON attendance FOR UPDATE TO authenticated
  USING ((SELECT staff_can('attendance'))
    OR student_id IN (SELECT s.id FROM students s WHERE s.room = (SELECT my_room())))
  WITH CHECK ((SELECT staff_can('attendance'))
    OR (room = (SELECT my_room()) AND student_id IN (SELECT s.id FROM students s WHERE s.room = (SELECT my_room()))));
CREATE POLICY "attendance delete" ON attendance FOR DELETE TO authenticated USING ((SELECT staff_can('attendance')));

-- 8) ผลสอบ: ใครก็ส่งคำตอบได้ (นักเรียนไม่ล็อกอิน) · อ่าน/ตรวจ/ลบ เฉพาะเจ้าของวิชาและผู้ดูแลสูงสุด
CREATE POLICY "exam_results submit" ON exam_results FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "exam_results read" ON exam_results FOR SELECT TO authenticated USING (
  (SELECT is_super()) OR (owner_id = (SELECT auth.uid()) AND ((SELECT staff_can('results')) OR (SELECT staff_can('exams')))));
CREATE POLICY "exam_results update" ON exam_results FOR UPDATE TO authenticated
  USING ((SELECT is_super()) OR (owner_id = (SELECT auth.uid()) AND ((SELECT staff_can('results')) OR (SELECT staff_can('exams')))))
  WITH CHECK ((SELECT is_super()) OR owner_id = (SELECT auth.uid()));
CREATE POLICY "exam_results delete" ON exam_results FOR DELETE TO authenticated USING (
  (SELECT is_super()) OR (owner_id = (SELECT auth.uid()) AND (SELECT staff_can('results'))));

-- 9) ข้อสอบ: นักเรียนต้องอ่านได้ (เฉลยที่ติดไปด้วยเป็นงานแยก) · แก้ได้เฉพาะเจ้าของวิชาและผู้ดูแลสูงสุด
CREATE POLICY "exam_subjects read" ON exam_subjects FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "exam_subjects insert" ON exam_subjects FOR INSERT TO authenticated WITH CHECK (
  (SELECT is_super()) OR ((SELECT staff_can('exams')) AND owner_id = (SELECT auth.uid())));
CREATE POLICY "exam_subjects update" ON exam_subjects FOR UPDATE TO authenticated
  USING ((SELECT is_super()) OR ((SELECT staff_can('exams')) AND owner_id = (SELECT auth.uid())))
  WITH CHECK ((SELECT is_super()) OR ((SELECT staff_can('exams')) AND owner_id = (SELECT auth.uid())));
CREATE POLICY "exam_subjects delete" ON exam_subjects FOR DELETE TO authenticated USING (
  (SELECT is_super()) OR ((SELECT staff_can('exams')) AND owner_id = (SELECT auth.uid())));

-- 10) ตั้งค่า: ปีการศึกษา = ผู้ดูแลสูงสุด · ตั้งเวลาสอบ/สลับข้อ = เจ้าของวิชานั้น
CREATE OR REPLACE FUNCTION can_set(k TEXT) RETURNS BOOLEAN
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.is_super() OR (public.staff_can('exams') AND EXISTS (
    SELECT 1 FROM public.exam_subjects e WHERE e.owner_id = auth.uid()
      AND k IN ('exam_shuffle:' || e.id::text, 'exam_window:' || e.id::text))) $$;
CREATE POLICY "app_settings read" ON app_settings FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "app_settings insert" ON app_settings FOR INSERT TO authenticated WITH CHECK (can_set(key));
CREATE POLICY "app_settings update" ON app_settings FOR UPDATE TO authenticated
  USING (can_set(key)) WITH CHECK (can_set(key));

-- 11) รูปใบหน้า: ปิดลิงก์สาธารณะ · ดูได้เฉพาะรูปของนักเรียนที่บัญชีนั้นมีสิทธิ์เห็น
UPDATE storage.buckets SET public = false WHERE id = 'face-photos';
CREATE POLICY "face-photos read" ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'face-photos' AND (
    (SELECT public.staff_can('attendance')) OR (SELECT public.staff_can('students'))
    OR EXISTS (SELECT 1 FROM public.students s WHERE s.room = (SELECT public.my_room())
               AND right(s.photo_url, length(objects.name) + 13) = '/face-photos/' || objects.name)));
CREATE POLICY "face-photos insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'face-photos' AND (SELECT public.staff_can('students')));
CREATE POLICY "face-photos update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'face-photos' AND (SELECT public.staff_can('students')))
  WITH CHECK (bucket_id = 'face-photos' AND (SELECT public.staff_can('students')));
CREATE POLICY "face-photos delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'face-photos' AND (SELECT public.staff_can('students')));

COMMIT;

-- ต้องเห็น 1 แถว: "ล็อกแล้ว" · รูปสาธารณะ = false · ครบ 27 กฎ
SELECT 'ล็อกแล้ว' AS ผล,
  (SELECT public FROM storage.buckets WHERE id = 'face-photos') AS รูปสาธารณะ,
  (SELECT count(*) FROM pg_policies WHERE (schemaname = 'public' AND tablename IN
     ('students','subjects','attendance','exam_results','exam_subjects','app_settings'))
     OR (schemaname = 'storage' AND policyname LIKE 'face-photos%')) AS จำนวนกฎ;
