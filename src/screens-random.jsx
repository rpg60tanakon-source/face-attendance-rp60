/* ===== สุ่มนักเรียนที่มาเรียน (ใช้ทั้งเมนูแยก และปุ่มในหน้ารายงานการเข้าเรียน) ===== */

const RANDOM_STORE = "randomPicked:v1";   // { "วันที่|วิชา|ห้อง": [id ที่ถูกสุ่มแล้ว] }
const RANDOM_SOUND = "randomSound";       // "0" = ปิดเสียง

const RANDOM_CSS = `
  .rp-stage { background: linear-gradient(160deg, #fff7ef, #eef5fc); border: 1px solid var(--border); border-radius: 18px; padding: 20px; }
  .rp-stage.rp-full { position: fixed; inset: 0; z-index: 70; border-radius: 0; overflow: auto; padding: 28px 32px; display: flex; flex-direction: column; }
  .rp-grid { display: grid; gap: 16px; justify-content: center; }
  .rp-card { background: #fff; border-radius: 16px; border: 2px solid var(--border); padding: 14px; text-align: center; box-shadow: 0 6px 18px rgba(20,93,160,.08); transition: transform .15s; }
  .rp-card.rp-win { border-color: var(--primary); box-shadow: 0 10px 30px rgba(244,124,28,.35); animation: rpPop .5s ease; }
  .rp-photo { width: 100%; aspect-ratio: 1 / 1; border-radius: 12px; object-fit: cover; background: var(--surface); display: flex; align-items: center; justify-content: center; color: var(--text-mute); }
  .rp-name { font-weight: 800; margin-top: 10px; line-height: 1.25; }
  .rp-sub { color: var(--text-dim); margin-top: 4px; }
  .rp-chip { display: inline-flex; align-items: center; gap: 4px; padding: 3px 10px; border-radius: 999px; background: #fff; border: 1px solid var(--border); font-size: 13px; }
  @keyframes rpPop { 0% { transform: scale(.85); } 60% { transform: scale(1.06); } 100% { transform: scale(1); } }
`;

// สุ่มเลขแบบยุติธรรม (crypto)
function rpRand(n) {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % n;
}
function rpShuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = rpRand(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// แปลงบันทึกการเช็คชื่อ → รายชื่อคนมาเรียน (ไม่ซ้ำคน, ไม่เอาสถานะ "ขาด")
function randomPoolFromAttendance(rows) {
  const map = new Map();
  (rows || []).forEach(a => {
    const s = a.students;
    if (!s || a.status === "absent") return;
    if (map.has(s.id)) return;
    map.set(s.id, {
      id: s.id,
      name: `${s.prefix || ""}${s.first_name || ""} ${s.last_name || ""}`.trim(),
      number: s.number,
      room: a.room || s.room || "",
      photo: s.photo_url || "",
    });
  });
  return [...map.values()];
}

function rpLoadPicked(key) {
  try { return (JSON.parse(localStorage.getItem(RANDOM_STORE) || "{}")[key]) || []; } catch (e) { return []; }
}
function rpSavePicked(key, ids) {
  let all = {};
  try { all = JSON.parse(localStorage.getItem(RANDOM_STORE) || "{}"); } catch (e) {}
  delete all[key];
  if (ids.length) all[key] = ids;
  const keys = Object.keys(all);
  while (keys.length > 30) delete all[keys.shift()]; // เก็บไม่เกิน 30 ชุดล่าสุด
  localStorage.setItem(RANDOM_STORE, JSON.stringify(all));
}

// ---- เสียง (สร้างด้วย Web Audio ไม่ต้องโหลดไฟล์) ----
let rpAudioCtx = null;
function rpAudio() {
  try {
    if (!rpAudioCtx) rpAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (rpAudioCtx.state === "suspended") rpAudioCtx.resume();
    return rpAudioCtx;
  } catch (e) { return null; }
}
function rpTone(freq, start, dur, type = "square", vol = 0.06) {
  const ctx = rpAudio(); if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  const t = ctx.currentTime + start;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(ctx.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
const rpTick = () => rpTone(700 + rpRand(500), 0, 0.04, "square", 0.04);
const rpFanfare = () => [523, 659, 784, 1047].forEach((f, i) => rpTone(f, i * 0.12, i === 3 ? 0.6 : 0.18, "triangle", 0.12));

function RandomPicker({ pool, storeKey, heading }) {
  const [count, setCount] = React.useState(1);
  const [picked, setPicked] = React.useState(() => rpLoadPicked(storeKey));
  const [slots, setSlots] = React.useState([]);     // คนที่แสดงอยู่ตอนนี้
  const [winners, setWinners] = React.useState([]); // ผลสุ่มล่าสุด (id)
  const [spinning, setSpinning] = React.useState(false);
  const [full, setFull] = React.useState(false);
  const [sound, setSound] = React.useState(() => localStorage.getItem(RANDOM_SOUND) !== "0");
  const timer = React.useRef(null);

  React.useEffect(() => { setPicked(rpLoadPicked(storeKey)); setWinners([]); setSlots([]); }, [storeKey]);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  React.useEffect(() => {
    if (!full) return;
    const onKey = e => { if (e.key === "Escape") setFull(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full]);

  const poolIds = new Set(pool.map(p => p.id));
  const pickedValid = picked.filter(id => poolIds.has(id));
  const remaining = pool.filter(p => !pickedValid.includes(p.id));
  const maxCount = Math.max(1, Math.min(10, pool.length));
  const n = Math.min(count, maxCount);

  const toggleSound = () => { const v = !sound; setSound(v); localStorage.setItem(RANDOM_SOUND, v ? "1" : "0"); };
  const resetRound = () => { setPicked([]); rpSavePicked(storeKey, []); setWinners([]); setSlots([]); };

  const spin = () => {
    if (spinning || pool.length === 0) return;
    if (sound) rpAudio(); // ปลดล็อกเสียงจากการกดปุ่ม
    // เลือกผู้โชคดีก่อน: จากคนที่ยังไม่ถูกสุ่ม ถ้าไม่พอ ขึ้นรอบใหม่แล้วเติมจากคนอื่น
    let rem = remaining, base = pickedValid;
    let win = rpShuffle(rem).slice(0, n);
    if (win.length < n) {
      base = [];
      const more = rpShuffle(pool.filter(p => !win.some(w => w.id === p.id))).slice(0, n - win.length);
      win = [...win, ...more];
    }
    if (rem.length === 0) base = [];
    setWinners([]);
    setSpinning(true);
    let delay = 55;
    const step = () => {
      setSlots(Array.from({ length: n }, () => pool[rpRand(pool.length)]));
      if (sound) rpTick();
      delay *= 1.11;
      if (delay < 420) { timer.current = setTimeout(step, delay); return; }
      // หยุด — แสดงผล
      setSlots(win);
      setWinners(win.map(w => w.id));
      const newPicked = [...base.filter(id => !win.some(w => w.id === id)), ...win.map(w => w.id)];
      setPicked(newPicked);
      rpSavePicked(storeKey, newPicked);
      setSpinning(false);
      if (sound) rpFanfare();
    };
    step();
  };

  const cardW = n === 1 ? (full ? 360 : 260) : n <= 3 ? (full ? 280 : 200) : (full ? 220 : 160);
  const pickedPeople = pickedValid.map(id => pool.find(p => p.id === id)).filter(Boolean);

  // เต็มจอ: ย้ายไปไว้ใต้ body (กัน transform/backdrop-filter ของหน้า/Modal ทำให้ position:fixed ไม่เต็มจอ)
  const wrap = (el) => full ? ReactDOM.createPortal(el, document.body) : el;
  return wrap(
    <div className={`rp-stage ${full ? "rp-full" : ""}`}>
      <style>{RANDOM_CSS}</style>

      {/* แถบควบคุม */}
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 16 }}>
        <div style={{ flex: 1, minWidth: 180 }}>
          <div style={{ fontWeight: 800, fontSize: full ? 22 : 17 }}>🎲 สุ่มนักเรียน{heading ? ` · ${heading}` : ""}</div>
          <div style={{ fontSize: 13, color: "var(--text-dim)" }}>
            มาเรียน {pool.length} คน · ยังไม่ถูกสุ่ม <strong style={{ color: "var(--primary)" }}>{remaining.length}</strong> คน
          </div>
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14 }}>
          สุ่มครั้งละ
          <select className="select" style={{ width: 80, height: 38 }} value={n} disabled={spinning}
            onChange={e => setCount(parseInt(e.target.value, 10))}>
            {Array.from({ length: maxCount }, (_, i) => i + 1).map(v => <option key={v} value={v}>{v} คน</option>)}
          </select>
        </label>
        <button className="btn btn-ghost btn-sm" onClick={toggleSound} title={sound ? "ปิดเสียง" : "เปิดเสียง"}>
          <i className={sound ? "fa-solid fa-volume-high" : "fa-solid fa-volume-xmark"} /> {sound ? "เสียงเปิด" : "เสียงปิด"}
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => setFull(!full)}>
          <i className={full ? "fa-solid fa-compress" : "fa-solid fa-expand"} /> {full ? "ออกจากเต็มจอ" : "เต็มจอ"}
        </button>
      </div>

      {/* เวที */}
      <div style={{ flex: full ? 1 : "none", display: "flex", flexDirection: "column", justifyContent: "center", minHeight: full ? 0 : 220 }}>
        {pool.length === 0 ? (
          <p style={{ textAlign: "center", color: "var(--text-dim)", padding: 30 }}>
            ยังไม่มีนักเรียนเช็คชื่อในวัน/วิชา/ห้องนี้ — เลือกตัวกรองใหม่ หรือให้นักเรียนเช็คชื่อก่อน
          </p>
        ) : slots.length === 0 ? (
          <div style={{ textAlign: "center", color: "var(--text-dim)", padding: 30 }}>
            <div style={{ fontSize: full ? 90 : 60 }}>🎲</div>
            กดปุ่ม <strong>สุ่มเลย</strong> ด้านล่าง
          </div>
        ) : (
          <div className="rp-grid" style={{ gridTemplateColumns: `repeat(auto-fit, ${cardW}px)` }}>
            {slots.map((p, i) => (
              <div key={spinning ? i : `w-${p.id}`} className={`rp-card ${!spinning && winners.includes(p.id) ? "rp-win" : ""}`}>
                {p.photo
                  ? <img className="rp-photo" src={p.photo} alt="" />
                  : <div className="rp-photo"><i className="fa-solid fa-user" style={{ fontSize: cardW / 3 }} /></div>}
                <div className="rp-name" style={{ fontSize: n === 1 ? (full ? 30 : 22) : (full ? 20 : 16) }}>{p.name}</div>
                <div className="rp-sub" style={{ fontSize: n === 1 ? 17 : 13 }}>
                  เลขที่ {p.number || "-"}{p.room ? ` · ${p.room}` : ""}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ display: "flex", justifyContent: "center", gap: 10, marginTop: 18, flexWrap: "wrap" }}>
        <button className="btn btn-primary" style={{ fontSize: full ? 22 : 18, padding: full ? "14px 48px" : "10px 36px", height: "auto" }}
          disabled={spinning || pool.length === 0} onClick={spin}>
          {spinning ? "กำลังสุ่ม..." : <>🎲 สุ่มเลย{n > 1 ? ` ${n} คน` : ""}</>}
        </button>
        <button className="btn btn-ghost" disabled={spinning || pickedValid.length === 0} onClick={resetRound}>
          <i className="fa-solid fa-rotate-left" /> เริ่มรอบใหม่
        </button>
      </div>

      {remaining.length === 0 && pool.length > 0 && !spinning && (
        <p style={{ textAlign: "center", color: "var(--success)", margin: "10px 0 0", fontWeight: 700 }}>
          ✓ สุ่มครบทุกคนแล้ว — กดสุ่มต่อจะเริ่มรอบใหม่อัตโนมัติ
        </p>
      )}

      {pickedPeople.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 6 }}>
            ถูกสุ่มแล้วในรอบนี้ {pickedPeople.length}/{pool.length} คน (จะไม่ถูกสุ่มซ้ำจนกว่าจะครบ)
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {pickedPeople.map((p, i) => (
              <span key={p.id} className="rp-chip"><span style={{ color: "var(--text-mute)" }}>{i + 1}.</span> {p.name}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---- เมนูแยก: สุ่มนักเรียน ---- */
function ScreenRandom({ showToast }) {
  const [subjects, setSubjects] = React.useState([]);
  const [date, setDate] = React.useState(new Date().toISOString().split("T")[0]);
  const [subject, setSubject] = React.useState(() => localStorage.getItem("randomSubject") || "");
  const [room, setRoom] = React.useState(() => localStorage.getItem("randomRoom") || "");
  const [rows, setRows] = React.useState([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => { DB.getSubjects().then(setSubjects).catch(e => console.error(e)); }, []);
  React.useEffect(() => {
    let alive = true;
    setLoading(true);
    const f = { date };
    if (subject) f.subject_id = subject;
    DB.getAttendance(f)
      .then(d => { if (alive) setRows(d); })
      .catch(() => showToast("โหลดข้อมูลการเช็คชื่อไม่สำเร็จ", "error"))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [date, subject]);

  const allPool = React.useMemo(() => randomPoolFromAttendance(rows), [rows]);
  const rooms = React.useMemo(() => [...new Set(allPool.map(p => p.room).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "th", { numeric: true })), [allPool]);
  const roomOk = !room || rooms.includes(room);
  const pool = allPool.filter(p => !room || !roomOk || p.room === room);
  const subjectName = (subjects.find(s => String(s.id) === String(subject)) || {}).subject_name;

  return (
    <div className="page-enter" style={{ maxWidth: 1100, margin: "0 auto", padding: "32px 20px" }}>
      <PageHeader title="สุ่มนักเรียน" subtitle="สุ่มเรียกนักเรียนจากคนที่เช็คชื่อมาเรียนแล้ว · ไม่ซ้ำจนกว่าจะครบทุกคน" />
      <Card style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <div className="field" style={{ minWidth: 150 }}>
            <label>วันที่</label>
            <input type="date" className="input" value={date} onChange={e => setDate(e.target.value)} />
          </div>
          <div className="field" style={{ minWidth: 200, flex: 1 }}>
            <label>รายวิชา</label>
            <select className="select" value={subject} onChange={e => { setSubject(e.target.value); localStorage.setItem("randomSubject", e.target.value); }}>
              <option value="">ทุกวิชา</option>
              {subjects.map(s => <option key={s.id} value={s.id}>{s.subject_code ? `${s.subject_code} ` : ""}{s.subject_name}</option>)}
            </select>
          </div>
          <div className="field" style={{ minWidth: 150 }}>
            <label>ห้อง</label>
            <select className="select" value={roomOk ? room : ""} onChange={e => { setRoom(e.target.value); localStorage.setItem("randomRoom", e.target.value); }}>
              <option value="">ทุกห้อง</option>
              {rooms.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
        </div>
      </Card>
      {loading ? <LoadingSpinner /> : (
        <RandomPicker pool={pool} storeKey={`${date}|${subject || "all"}|${(roomOk && room) || "all"}`}
          heading={[subjectName, roomOk && room].filter(Boolean).join(" · ")} />
      )}
    </div>
  );
}
