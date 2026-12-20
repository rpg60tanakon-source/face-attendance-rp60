/* ===== กันคำตอบข้อสอบหาย =====
   1) ExamDraft — สำรองคำตอบลงเครื่องทุกครั้งที่ตอบ (เครื่องดับ/รีเฟรช → กลับมาทำต่อได้)
   2) ExamQueue — ข้อสอบที่กดส่งแล้วแต่ยังไม่ถึงฐานข้อมูล ส่งซ้ำอัตโนมัติจนสำเร็จ
   ทุกชุดมี id (UUID) ของตัวเองตั้งแต่เริ่มสอบ ใช้เป็น id ของแถวใน exam_results
   → ส่งซ้ำกี่ครั้งก็ได้แถวเดียว (ซ้ำ = error 23505 = ถือว่าสำเร็จแล้ว) */

const EXAM_OUTBOX_KEY = "examOutbox:v1";   // [{ record, queuedAt }]
const EXAM_DRAFT_KEY = "examDrafts:v1";    // { id: draft }
const EXAM_KEEP_MS = 24 * 3600 * 1000;     // เก็บในเครื่องไม่เกิน 24 ชม. (ทั้งข้อสอบที่ทำค้าง และที่ส่งไม่สำเร็จ)

// crypto.randomUUID ใช้ไม่ได้บน http://IP → สร้างเองจาก getRandomValues
function examUuid() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const ExamDraft = {
  _all() { try { return JSON.parse(localStorage.getItem(EXAM_DRAFT_KEY)) || {}; } catch (e) { return {}; } },
  _write(all) {
    try { localStorage.setItem(EXAM_DRAFT_KEY, JSON.stringify(all)); return true; }
    catch (e) { console.error("สำรองคำตอบลงเครื่องไม่ได้:", e); return false; }
  },
  list() {
    const all = this._all();
    const live = Object.values(all).filter(d => Date.now() - d.startedAt < EXAM_KEEP_MS);
    if (live.length !== Object.keys(all).length) this._write(Object.fromEntries(live.map(d => [d.id, d])));
    return live.sort((a, b) => b.startedAt - a.startedAt);
  },
  save(d) { const all = this._all(); all[d.id] = d; return this._write(all); },
  remove(id) { const all = this._all(); delete all[id]; this._write(all); },
};

const ExamQueue = {
  _mem: [],              // ใช้แทนเมื่อเบราว์เซอร์ไม่ให้เขียน localStorage
  _sending: new Map(),   // id → promise (กันส่งชุดเดียวกันซ้อน)
  _listeners: new Set(),
  _timer: null,
  _fails: 0,
  _sent: new Set(),      // ชุดที่ส่งสำเร็จแล้วตั้งแต่เปิดหน้านี้
  viewingId: null,       // ชุดที่หน้าผลสอบกำลังแสดงอยู่ (ไม่ต้องขึ้นแถบเตือนซ้ำ)

  _stored() { try { return JSON.parse(localStorage.getItem(EXAM_OUTBOX_KEY)) || []; } catch (e) { return []; } },
  list() {
    const s = this._stored();
    return [...s, ...this._mem.filter(m => !s.some(x => x.record.id === m.record.id))].filter(x => !this._old(x));
  },
  _old(x) { return Date.now() - new Date(x.queuedAt).getTime() >= EXAM_KEEP_MS; },
  // ลบชุดที่เกิน 24 ชม. ออกจากเครื่องจริง
  _purge() {
    const gone = [...this._stored(), ...this._mem].filter(x => this._old(x));
    gone.forEach(x => this._remove(x.record.id));
    if (gone.length) this._notify();
  },
  isSent(id) { return this._sent.has(id); },
  has(id) { return this.list().some(x => x.record.id === id); },
  subscribe(fn) { this._listeners.add(fn); return () => this._listeners.delete(fn); },
  _notify() { this._listeners.forEach(fn => fn()); },

  // เก็บก่อนส่งเสมอ · คืน true ถ้าเก็บลงเครื่องได้จริง
  add(record) {
    const item = { record, queuedAt: new Date().toISOString() };
    let ok = true;
    try { localStorage.setItem(EXAM_OUTBOX_KEY, JSON.stringify([...this._stored(), item])); }
    catch (e) { ok = false; this._mem.push(item); }
    this._notify();
    return ok;
  },
  _remove(id) {
    this._mem = this._mem.filter(x => x.record.id !== id);
    try { localStorage.setItem(EXAM_OUTBOX_KEY, JSON.stringify(this._stored().filter(x => x.record.id !== id))); } catch (e) {}
    ExamDraft.remove(id);
  },

  // ส่งหนึ่งชุด → { ok, error }
  send(id, { retry = true } = {}) {
    if (this._sending.has(id)) return this._sending.get(id);
    const item = this.list().find(x => x.record.id === id);
    if (!item) return Promise.resolve({ ok: this._sent.has(id), error: "เกิน 24 ชั่วโมงแล้ว" });
    const p = (async () => {
      // ส่งซ้ำ: ใช้เวลาที่นักเรียนกดส่งจริง ไม่ใช่เวลาที่เน็ตกลับมา
      const d = new Date(item.queuedAt);
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const rec = retry ? { ...item.record, submitted_at: item.queuedAt, exam_date: day } : item.record;
      try {
        await DB.submitExamResult(rec);
        this._remove(id);
        this._sent.add(id);
        return { ok: true };
      } catch (e) {
        console.error("ส่งข้อสอบไม่สำเร็จ:", e);
        return { ok: false, error: e.message || e.details || "เชื่อมต่อไม่ได้" };
      }
    })();
    this._sending.set(id, p);
    this._notify();
    return p.then(r => {
      this._sending.delete(id);
      this._fails = r.ok ? 0 : this._fails + 1;
      this._notify();
      this._schedule();
      return r;
    });
  },
  isSending(id) { return this._sending.has(id); },

  async flush() {
    this._purge();
    for (const x of this.list()) await this.send(x.record.id);
  },
  // ลองใหม่ใน 5 → 10 → 20 → สูงสุด 60 วิ + สุ่มเหลื่อมกัน (ทั้งห้องจะได้ไม่ยิงพร้อมกัน)
  _schedule() {
    clearTimeout(this._timer);
    if (!this.list().length) return;
    const wait = Math.min(60000, 5000 * Math.pow(2, Math.max(0, this._fails - 1)));
    this._timer = setTimeout(() => this.flush(), wait + Math.random() * 3000);
  },
};

// เปิดเว็บมาแล้วมีของค้าง / เน็ตกลับมา → ส่งเลย
ExamQueue._purge();
ExamQueue._schedule();
window.addEventListener("online", () => { ExamQueue._fails = 0; setTimeout(() => ExamQueue.flush(), Math.random() * 3000); });
window.addEventListener("beforeunload", (e) => {
  if (ExamQueue.list().length) { e.preventDefault(); e.returnValue = "ยังส่งข้อสอบไม่สำเร็จ"; }
});

function useExamQueue() {
  const [, tick] = React.useState(0);
  React.useEffect(() => ExamQueue.subscribe(() => tick(n => n + 1)), []);
  return ExamQueue;
}

// แถบเตือนทุกหน้า เมื่อเครื่องนี้มีข้อสอบที่ยังส่งไม่ถึง
function ExamQueueBanner() {
  const q = useExamQueue();
  const items = q.list().filter(x => x.record.id !== q.viewingId);
  if (!items.length) return null;
  const sending = items.some(x => q.isSending(x.record.id));
  return (
    <div style={{
      margin: "12px 20px 0", padding: "10px 16px", borderRadius: 12, fontSize: 14,
      display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap",
      background: "var(--warn-soft)", border: "1px solid var(--warn)",
    }}>
      <span style={{ flex: 1, minWidth: 220 }}>
        ⚠️ เครื่องนี้มีข้อสอบที่ยังส่งไม่สำเร็จ <strong>{items.length}</strong> ชุด
        ({items.map(x => x.record.student_name).join(", ")}) — ระบบกำลังส่งซ้ำให้ อย่าเพิ่งปิดหน้านี้
      </span>
      <button className="btn btn-primary btn-sm" disabled={sending} onClick={() => q.flush()}>
        {sending ? "กำลังส่ง..." : "ส่งตอนนี้"}
      </button>
    </div>
  );
}
