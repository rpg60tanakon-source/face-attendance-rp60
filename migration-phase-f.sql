-- Phase F: เลขที่/รหัสสอบในผลสอบเก็บเป็นข้อความ เพื่อให้รหัสสอบที่ขึ้นต้นด้วย 0 (เช่น 01001) ไม่หาย
-- รันซ้ำได้ (ถ้าเป็น text อยู่แล้ว คำสั่งนี้ไม่เปลี่ยนอะไร) · ข้อมูลเดิม เช่น 5 จะกลายเป็น "5"
ALTER TABLE exam_results ALTER COLUMN student_number TYPE TEXT USING student_number::text;
