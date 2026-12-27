/* ===== สลับข้อ / สลับตัวเลือก (ตั้งค่าต่อวิชาในหน้าจัดการข้อสอบ) =====
   สลับเฉพาะ "การแสดงผล" — คำตอบยังเก็บด้วยเลขข้อและตัวเลือกเดิมตามไฟล์ข้อสอบ
   → การตรวจ, ผลสอบ, ข้อสอบกระดาษ ใช้ได้เหมือนเดิมทุกอย่าง */

const EXAM_LETTERS = ["A", "B", "C", "D"];
// ตัวเลือกที่ต้องอยู่ตำแหน่งเดิม เช่น "ถูกทุกข้อ"
const EXAM_PIN_RE = /ทุกข้อ|(ถูก|ผิด|ใช่)(หมด|ทั้งหมด)|ที่กล่าวมา|ข้างต้น|ไม่มีข้อ(ใด|ไหน)|ไม่มีคำตอบ|(all|none|any) of the above/i;
// ตัวเลือกที่อ้างถึงตัวเลือกอื่น เช่น "ข้อ ก และ ข ถูก" → ห้ามสลับทั้งข้อ
const EXAM_REF_RE = /ข้อ\s*[กขคง]([\s.,)]|และ|กับ|หรือ|ถูก|ผิด|$)|(^|[\s(,]|ทั้ง|ข้อ)[กขคง]\.?\s*(และ|กับ|หรือ|,|-)\s*(ข้อ\s*)?[กขคง]([\s.,)]|ถูก|ผิด|$)|\b[A-D]\s*(,|&|and|or|และ|กับ|หรือ)\s*(ข้อ\s*)?[A-D]\b/i;
// โจทย์ที่อ้างถึงข้ออื่น เช่น "จากข้อ 5"
const EXAM_LINK_RE = /ข้อ\s*(ที่\s*)?\d|ข้อ(ก่อนหน้า|ที่แล้ว|ที่ผ่านมา|ถัดไป)|(โจทย์|สถานการณ์|ภาพ|ตาราง|บทความ|ข้อความ|โปรแกรม|โค้ด)(ข้างต้น|ด้านบน|เดิม)/;

function examChoiceOrder(q) {
  const opts = q.options || {};
  const text = l => String(opts[l] || "").trim();
  // ตัดคำว่า "เกี่ยวข้อง/ขัดข้อง" ออกก่อน ไม่งั้นถูกอ่านเป็น "ข้อ ง"
  const refs = l => EXAM_REF_RE.test(text(l).replace(/(เกี่ยว|ขัด)ข้อง/g, " "));
  if (EXAM_LETTERS.some(refs)) return EXAM_LETTERS;
  const free = EXAM_LETTERS.filter(l => text(l) && !EXAM_PIN_RE.test(text(l)));
  const mixed = rpShuffle(free);
  return EXAM_LETTERS.map(l => free.includes(l) ? mixed.shift() : l);
}

// สร้างลำดับของนักเรียนหนึ่งคน → { q: [เลขข้อเดิม...], c: { เลขข้อเดิม: ["C","A",...] } }
// ข้อปรนัยสลับกับปรนัย อัตนัยสลับกับอัตนัย (ไม่ปนกัน)
function makeExamOrder(questions, shuffle) {
  const s = shuffle || {};
  const order = { q: questions.map((_, i) => i), c: {} };
  if (s.q) {
    const isText = i => questions[i].type === "text";
    const text = rpShuffle(order.q.filter(isText)), choice = rpShuffle(order.q.filter(i => !isText(i)));
    order.q = order.q.map(i => (isText(i) ? text : choice).shift());
  }
  if (s.c) questions.forEach((q, i) => { if (q.type !== "text") order.c[i] = examChoiceOrder(q); });
  return order;
}

// ลำดับที่ใช้แสดง — ถ้าไม่มี/จำนวนข้อเปลี่ยนไปแล้ว ใช้ลำดับเดิม (ข้อสอบต้องครบทุกข้อเสมอ)
function examQuestionOrder(order, questions) {
  return order && order.q && order.q.length === questions.length ? order.q : questions.map((_, i) => i);
}

// ปุ่มเปิด/ปิดในหน้าจัดการข้อสอบ — กดแล้วบันทึกทันที
function ExamShuffleToggles({ subject, value, onChange, showToast }) {
  const [saving, setSaving] = React.useState(false);
  const v = value || {};
  const qs = subject.questions || [];
  const linked = qs.map((q, i) => EXAM_LINK_RE.test(q.q || "") ? i + 1 : 0).filter(Boolean);
  const toggle = async (key) => {
    const next = { q: !!v.q, c: !!v.c, [key]: !v[key] };
    if (key === "q" && next.q && linked.length &&
      !confirm(`โจทย์ข้อ ${linked.join(", ")} ดูเหมือนอ้างถึงข้ออื่น ถ้าสลับข้อ นักเรียนอาจงง\nต้องการเปิดสลับข้อต่อหรือไม่?`)) return;
    setSaving(true);
    try {
      await DB.setExamShuffle(subject.id, next);
      onChange(next);
      showToast(`${key === "q" ? "สลับข้อ" : "สลับตัวเลือก"}: ${next[key] ? "เปิด" : "ปิด"}แล้ว`, "success");
    } catch (e) { showToast("บันทึกการตั้งค่าไม่สำเร็จ: " + (e.message || ""), "error"); }
    setSaving(false);
  };
  const box = (key, label) => (
    <label style={{
      display: "inline-flex", gap: 6, alignItems: "center", padding: "4px 12px", borderRadius: 999, fontSize: 13,
      cursor: saving ? "wait" : "pointer", fontWeight: v[key] ? 600 : 400,
      background: v[key] ? "var(--success-soft)" : "var(--surface)",
      border: `1px solid ${v[key] ? "var(--success)" : "var(--border)"}`,
    }}>
      <input type="checkbox" checked={!!v[key]} disabled={saving} onChange={() => toggle(key)} /> {label}
    </label>
  );
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
      {box("q", "🔀 สลับข้อ")}
      {box("c", "🔀 สลับตัวเลือก")}
    </div>
  );
}
