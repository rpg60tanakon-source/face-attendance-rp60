/* ===== เครื่องอ่านบัตรประชาชน (ผ่านโปรแกรมตัวกลาง idcard-bridge ที่รันในเครื่อง) =====
   โปรแกรมตัวกลางส่งให้แค่ คำนำหน้า/ชื่อ/นามสกุล/รูป — ไม่อ่านเลขบัตร วันเกิด ที่อยู่
   เปิดใช้ต่อเครื่อง (localStorage idcardEnabled) เพราะเรียก localhost แล้วเบราว์เซอร์อาจถามสิทธิ์ "เข้าถึงเครือข่ายในเครื่อง" */
const IDCARD_BRIDGE = "http://127.0.0.1:47811";

async function idcardFetch(path, timeout) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(IDCARD_BRIDGE + path, { signal: ctl.signal });
    return await r.json();
  } finally { clearTimeout(t); }
}

// state: off | offline | noreader | waiting | reading | done | error
function useIdCardReader(onCard) {
  const [enabled, setEnabledState] = React.useState(() => {
    try { return localStorage.getItem("idcardEnabled") === "1"; } catch (e) { return false; }
  });
  const [state, setState] = React.useState(enabled ? "offline" : "off");
  const [error, setError] = React.useState("");
  const onCardRef = React.useRef(onCard);
  onCardRef.current = onCard;
  const lastCard = React.useRef(false);

  const setEnabled = (v) => {
    try { localStorage.setItem("idcardEnabled", v ? "1" : "0"); } catch (e) { /* ignore */ }
    lastCard.current = false;
    setEnabledState(v);
    setState(v ? "offline" : "off");
  };

  const read = async () => {
    setState("reading"); setError("");
    try {
      const d = await idcardFetch("/read?photo=1", 15000);
      if (!d.ok) {
        const msg = d.error === "NO_CARD" ? "ไม่พบบัตร" : d.error === "NOT_THAI_ID" ? "บัตรนี้ไม่ใช่บัตรประชาชนไทย" : "อ่านบัตรไม่สำเร็จ: " + d.error;
        setState("error"); setError(msg + " — ลองถอดแล้วเสียบใหม่");
        return;
      }
      onCardRef.current({
        prefix: d.prefix || "",
        first_name: [d.first_name, d.middle_name].filter(Boolean).join(" "),
        last_name: d.last_name || "",
        photo: d.photo ? "data:image/jpeg;base64," + d.photo : null,
      });
      setState("done");
    } catch (e) {
      setState("error"); setError("อ่านบัตรไม่สำเร็จ — ลองถอดแล้วเสียบใหม่");
    }
  };

  React.useEffect(() => {
    if (!enabled) return;
    let stop = false, timer = null;
    const tick = async () => {
      let next = 1500;
      try {
        const s = await idcardFetch("/status", 2000);
        if (stop) return;
        if (!s.readers || !s.readers.length) { setState("noreader"); lastCard.current = false; }
        else if (!s.card) { lastCard.current = false; setState(st => (st === "reading" ? st : "waiting")); }
        else if (!lastCard.current) { lastCard.current = true; await read(); }
      } catch (e) {
        if (stop) return;
        setState("offline"); lastCard.current = false; next = 5000;
      }
      if (!stop) timer = setTimeout(tick, next);
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, [enabled]);

  return { enabled, setEnabled, state, error, readAgain: read };
}

function IdCardPanel({ reader }) {
  const { enabled, setEnabled, state, error, readAgain } = reader;
  if (!enabled) {
    return (
      <button className="btn btn-ghost btn-sm" style={{ marginBottom: 16 }} onClick={() => setEnabled(true)}>
        💳 กรอกจากบัตรประชาชน (เครื่องอ่านบัตร)
      </button>
    );
  }
  const info = {
    offline: ["var(--danger)", "ไม่พบโปรแกรมอ่านบัตร — เปิดไฟล์ start.cmd ในโฟลเดอร์ idcard-bridge ก่อน"],
    noreader: ["var(--danger)", "ไม่พบเครื่องอ่านบัตร — เสียบสาย USB ของเครื่องอ่าน"],
    waiting: ["var(--accent)", "พร้อมแล้ว — เสียบบัตรประชาชน (หันชิปขึ้น) ระบบจะกรอกชื่อให้เอง"],
    reading: ["var(--warn)", "กำลังอ่านบัตร... อย่าเพิ่งดึงบัตรออก"],
    done: ["var(--success)", "อ่านบัตรแล้ว ✓ ตรวจข้อมูลแล้วถอดบัตรออก — เสียบใบถัดไปได้เลย"],
    error: ["var(--danger)", error],
  }[state] || ["var(--text-dim)", ""];
  return (
    <div style={{
      display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 16,
      padding: "10px 12px", borderRadius: 10, background: "var(--surface)", border: "1px solid var(--border)", fontSize: 13,
    }}>
      <span style={{ width: 10, height: 10, borderRadius: "50%", background: info[0], flexShrink: 0 }} />
      <span style={{ flex: 1, minWidth: 180 }}>💳 {info[1]}</span>
      {(state === "error" || state === "done") && (
        <button className="btn btn-ghost btn-sm" onClick={readAgain}>อ่านซ้ำ</button>
      )}
      <button className="btn btn-ghost btn-sm" style={{ color: "var(--text-dim)" }} onClick={() => setEnabled(false)}>ปิด</button>
    </div>
  );
}
