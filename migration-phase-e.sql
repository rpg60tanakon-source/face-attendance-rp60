-- Phase E: นักเรียนที่คาดว่าจะลาออก (ไม่นับในยอดเช็คชื่อ/รายชื่อคนไม่มาเรียน)
-- รันซ้ำได้ · ตาราง students มี UPDATE policy อยู่แล้ว
ALTER TABLE students ADD COLUMN IF NOT EXISTS leaving BOOLEAN NOT NULL DEFAULT false;
