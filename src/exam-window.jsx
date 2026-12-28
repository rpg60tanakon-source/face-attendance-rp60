/* ===== ตั้งเวลาเปิด-ปิดการเข้าสอบ (ต่อวิชา แยกแต่ละห้อง) =====
   เก็บใน app_settings คีย์ exam_window:<id วิชา> = { "ห้อง": { open: ISO, close: ISO } } · ห้องที่ไม่มี = เข้าได้ตลอด
   เวลาปิด = ปิดแค่ประตูทางเข้า คนที่เริ่มสอบแล้วทำต่อได้จนครบเวลาของวิชา (ผู้ใช้เลือก) */

// เวลาจากเซิร์ฟเวอร์เว็บ (header Date) ไม่ใช้นาฬิกาเครื่องนักเรียน
const ExamClock = {
  _base: null, // เวลาเซิร์ฟเวอร์ ณ performance.now() = 0
  async sync() {
    const t0 = performance.now();
    const res = await fetch("/?clock=" + Date.now() + Math.random(), { method: "HEAD", cache: "no-store" });
    const t1 = performance.now();
    const server = Date.parse(res.headers.get("Date") || "");
    if (!server) throw new Error("อ่านเวลาจากอินเทอร์เน็ตไม่ได้");
    this._base = server + 500 - (t0 + t1) / 2; // header ละเอียดแค่วินาที → บวกครึ่งวินาที
  },
  ready() { return this._base !== null; },
  now() { return this._base + performance.now(); },
};

// "none" ไม่ได้ตั้งเวลา · "before" ยังไม่เปิด · "open" · "closed"
function examWindowStatus(win, now) {
  if (!win || !win.open || !win.close) return "none";
  if (now < Date.parse(win.open)) return "before";
  return now < Date.parse(win.close) ? "open" : "closed";
}

const EXAM_TZ = "Asia/Bangkok";
const examFmtDay = iso => new Date(iso).toLocaleDateString("th-TH", { timeZone: EXAM_TZ, day: "numeric", month: "short", year: "2-digit" });
const examFmtTime = iso => new Date(iso).toLocaleTimeString("en-GB", { timeZone: EXAM_TZ, hour: "2-digit", minute: "2-digit" });
const examFmtWindow = w => `${examFmtDay(w.open)} ${examFmtTime(w.open)}–${examFmtTime(w.close)} น.`;

function examCountdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(s / 86400), p = n => String(n).padStart(2, "0");
  return (d ? `${d} วัน ` : "") + `${p(Math.floor(s % 86400 / 3600))}:${p(Math.floor(s % 3600 / 60))}:${p(s % 60)}`;
}

// โหลดเวลาของวิชา + เทียบนาฬิกา (วิชาที่ไม่ได้ตั้งเวลาไม่ต้องพึ่งนาฬิกา)
async function loadExamWindow(id) {
  const wins = await DB.getExamWindow(id);
  if (Object.keys(wins).length) await ExamClock.sync();
  return wins;
}

// ระหว่างหน้าเลือกห้อง/กรอกชื่อ: เดินนาฬิกาทุกวินาที + อ่านเวลาที่ครูตั้งใหม่ทุก 30 วินาที
function useExamWindow(subjectId, initial, active) {
  const [wins, setWins] = React.useState({});
  const [, tick] = React.useState(0);
  React.useEffect(() => { setWins(initial || {}); }, [subjectId, initial]);
  React.useEffect(() => {
    if (!active || !subjectId) return;
    let alive = true;
    const t = setInterval(() => tick(n => n + 1), 1000);
    const p = setInterval(async () => {
      try { const w = await loadExamWindow(subjectId); if (alive) setWins(w); } catch (e) {} // เน็ตสะดุด = ใช้ค่าเดิม
    }, 30000);
    return () => { alive = false; clearInterval(t); clearInterval(p); };
  }, [subjectId, active]);
  return room => {
    const win = wins[room], now = ExamClock.ready() ? ExamClock.now() : 0;
    return { win, now, status: examWindowStatus(win, now) };
  };
}

// ข้อความสถานะสำหรับนักเรียน
function ExamWindowNote({ info, style }) {
  const { win, now, status } = info;
  if (status === "none") return null;
  const c = { before: "warn", open: "success", closed: "danger" }[status];
  return (
    <div style={{ fontSize: 13, lineHeight: 1.6, color: `var(--${c})`, fontWeight: 600, ...style }}>
      {status === "before" && <>⏳ เปิดสอบ {examFmtDay(win.open)} {examFmtTime(win.open)} น.<br />อีก <span className="mono">{examCountdown(Date.parse(win.open) - now)}</span></>}
      {status === "open" && <>🟢 ต้องกดเริ่มสอบก่อน {examFmtTime(win.close)} น.</>}
      {status === "closed" && <>⛔ หมดเวลาเข้าสอบแล้ว<br />(ปิด {examFmtDay(win.close)} {examFmtTime(win.close)} น.)</>}
    </div>
  );
}

// ---------- ฝั่งครู: ปุ่ม + หน้าต่างตั้งเวลาในหน้าจัดการข้อสอบ ----------
// เวลาไทยเสมอ ไม่ขึ้นกับเขตเวลาของเครื่อง
const examToIso = (date, time) => new Date(`${date}T${time}:00+07:00`).toISOString();
const examIsoDate = iso => new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(0, 10);

function ExamWindowEditor({ subject, value, onChange, showToast }) {
  const rooms = Object.keys(subject.rooms || {});
  const [rows, setRows] = React.useState(null); // null = ปิดหน้าต่าง
  const [saving, setSaving] = React.useState(false);
  const wins = value || {};
  const setCount = rooms.filter(r => wins[r]).length;
  const duration = subject.duration_minutes || subject.durationMinutes || 60;

  const open = () => setRows(Object.fromEntries(rooms.map(r => [r, wins[r]
    ? { date: examIsoDate(wins[r].open), from: examFmtTime(wins[r].open), to: examFmtTime(wins[r].close) }
    : { date: "", from: "", to: "" }])));
  const setRow = (r, patch) => setRows(m => ({ ...m, [r]: { ...m[r], ...patch } }));

  const save = async () => {
    const next = {};
    for (const r of rooms) {
      const { date, from, to } = rows[r];
      if (!date && !from && !to) continue;
      if (!date || !from || !to) { showToast(`ห้อง ${r}: กรุณากรอกวันที่ เวลาเปิด และเวลาปิดให้ครบ`, "error"); return; }
      if (to <= from) { showToast(`ห้อง ${r}: เวลาปิดต้องหลังเวลาเปิด`, "error"); return; }
      next[r] = { open: examToIso(date, from), close: examToIso(date, to) };
    }
    const past = Object.keys(next).filter(r => Date.parse(next[r].close) < Date.now());
    if (past.length && !confirm(`ห้อง ${past.join(", ")} เวลาปิดผ่านไปแล้ว นักเรียนจะเข้าสอบไม่ได้\nต้องการบันทึกหรือไม่?`)) return;
    setSaving(true);
    try {
      await DB.setExamWindow(subject.id, next);
      onChange(next); setRows(null);
      showToast(Object.keys(next).length ? "บันทึกเวลาสอบแล้ว" : "ยกเลิกการตั้งเวลาแล้ว เข้าสอบได้ตลอด", "success");
    } catch (e) { showToast("บันทึกเวลาสอบไม่สำเร็จ: " + (e.message || ""), "error"); }
    setSaving(false);
  };

  return (
    <div style={{ marginTop: 8 }}>
      <button className="btn btn-ghost btn-sm" onClick={open}>
        ⏰ ตั้งเวลาสอบ{setCount ? ` (${setCount}/${rooms.length} ห้อง)` : ""}
      </button>
      {setCount > 0 && (
        <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 6, lineHeight: 1.7 }}>
          {rooms.map(r => <div key={r}>{r}: {wins[r] ? examFmtWindow(wins[r]) : "เข้าได้ตลอด"}</div>)}
        </div>
      )}
      {rows && ReactDOM.createPortal(
        <Modal open wide onClose={() => setRows(null)} title={`⏰ ตั้งเวลาสอบ · ${subject.name}`}>
          <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--text-dim)", lineHeight: 1.7 }}>
            นักเรียนกดเริ่มสอบได้เฉพาะช่วงเวลาเปิดถึงเวลาปิด · คนที่เริ่มแล้วทำต่อได้จนครบ {duration} นาที แม้เลยเวลาปิด
            · ห้องที่เว้นว่างไว้เข้าสอบได้ตลอด
          </p>
          {rooms.map((r, i) => {
            const v = rows[r];
            return (
              <div key={r} style={{ padding: "12px 14px", marginBottom: 10, borderRadius: 10, border: "1px solid var(--border)", background: "var(--surface)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                  <strong style={{ flex: 1 }}>🏫 {r}</strong>
                  {i === 0 && rooms.length > 1 && (
                    <button className="btn btn-ghost btn-sm" onClick={() => setRows(Object.fromEntries(rooms.map(x => [x, { ...v }])))}>
                      ใช้เวลานี้กับทุกห้อง
                    </button>
                  )}
                  <button className="btn btn-ghost btn-sm" onClick={() => setRow(r, { date: "", from: "", to: "" })}>ล้าง</button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
                  {[["date", "วันที่สอบ", "date"], ["from", "เวลาเปิด", "time"], ["to", "เวลาปิดรับเข้าสอบ", "time"]].map(([k, label, type]) => (
                    <div className="field" key={k}>
                      <label>{label}</label>
                      <input className="input" type={type} value={v[k]} aria-label={`${label} ${r}`}
                        onChange={e => setRow(r, { [k]: e.target.value })} />
                    </div>
                  ))}
                </div>
                {v.date && v.from && v.to && v.to > v.from && (
                  <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 8 }}>
                    {examFmtWindow({ open: examToIso(v.date, v.from), close: examToIso(v.date, v.to) })}
                    {" "}· คนสุดท้ายสอบเสร็จไม่เกิน {examFmtTime(new Date(Date.parse(examToIso(v.date, v.to)) + duration * 60000).toISOString())} น.
                  </div>
                )}
              </div>
            );
          })}
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
            <button className="btn btn-ghost" onClick={() => setRows(null)}>ยกเลิก</button>
            <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? "กำลังบันทึก..." : "💾 บันทึกเวลาสอบ"}</button>
          </div>
        </Modal>, document.body)}
    </div>
  );
}
