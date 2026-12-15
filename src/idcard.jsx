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
function useIdCardReader(onCard, opts) {
  const withPhoto = !opts || opts.photo !== false; // photo:false = ไม่ขอรูปจากโปรแกรมตัวกลางเลย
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
      const d = await idcardFetch(withPhoto ? "/read?photo=1" : "/read", 15000);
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

/* แจ้งการใช้ข้อมูลส่วนบุคคล (PDPA) — แสดงคู่กับแผงเครื่องอ่านบัตรทุกที่
   notice = { title, purpose, keep, extra? } — ข้อความเฉพาะของแต่ละหน้า */
const IDCARD_DATA_READ = "คำนำหน้า ชื่อ นามสกุล และรูปถ่ายบนบัตร เท่านั้น — ระบบไม่อ่านเลขประจำตัวประชาชน วันเดือนปีเกิด ที่อยู่ หรือข้อมูลอื่นในบัตร";
const IDCARD_CONTROLLER = "โรงเรียนราชประชานุเคราะห์ 60 จังหวัดเชียงใหม่";

function IdCardNotice({ notice }) {
  const [open, setOpen] = React.useState(() => {
    try { return localStorage.getItem("idcardNoticeOpen") !== "0"; } catch (e) { return true; }
  });
  if (!notice) return null;
  const toggle = () => setOpen(o => { try { localStorage.setItem("idcardNoticeOpen", o ? "0" : "1"); } catch (e) {} return !o; });
  const chip = (bg, color) => ({ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 9px", borderRadius: 999,
    fontSize: 11.5, fontWeight: 600, background: bg, color, margin: "4px 4px 0 0" });
  const items = [
    { icon: "fa-bullseye", color: "var(--primary)", label: "วัตถุประสงค์", body: notice.purpose },
    { icon: "fa-id-card", color: "var(--accent)", label: "ข้อมูลที่อ่านจากบัตร", body: (
      <>
        <div>
          {["คำนำหน้า", "ชื่อ", "นามสกุล", "รูปถ่าย"].map(t => <span key={t} style={chip("var(--accent-soft)", "var(--accent)")}>✓ {t}</span>)}
        </div>
        <div>
          {["เลขบัตรประชาชน", "วันเกิด", "ที่อยู่"].map(t => <span key={t} style={chip("var(--success-soft)", "var(--success)")}>✕ ไม่อ่าน{t}</span>)}
        </div>
      </>
    ) },
    { icon: "fa-database", color: "#7c3aed", label: "การจัดเก็บ", body: notice.keep },
    { icon: "fa-building-columns", color: "var(--accent)", label: "ผู้ควบคุมข้อมูล",
      body: IDCARD_CONTROLLER + " — เจ้าของข้อมูลขอดู แก้ไข หรือลบข้อมูลของตนได้ที่ผู้ดูแลระบบของโรงเรียน" },
    { icon: "fa-hand", color: "var(--success)", label: "ทางเลือกของเจ้าของบัตร",
      body: "ไม่ประสงค์ให้อ่านบัตรด้วยเครื่องได้ — เจ้าหน้าที่จะตรวจบัตรด้วยตาและกรอกข้อมูลให้แทน" },
  ];
  return (
    <div style={{ marginBottom: 14, borderRadius: 14, background: "var(--card, #fff)", border: "1px solid var(--border)",
      borderLeft: "4px solid var(--accent)", boxShadow: "var(--shadow-lg)", overflow: "hidden" }}>
      <div onClick={toggle} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", cursor: "pointer",
        background: "linear-gradient(90deg, var(--accent-soft), transparent 70%)" }}>
        <div style={{ width: 38, height: 38, borderRadius: 10, background: "var(--accent)", color: "#fff", flexShrink: 0,
          display: "flex", alignItems: "center", justifyContent: "center", fontSize: 17 }}>
          <i className="fa-solid fa-shield-halved" />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 14, color: "var(--accent)" }}>{notice.title || "แจ้งการใช้ข้อมูลส่วนบุคคลจากบัตรประชาชน"}</div>
          <div style={{ fontSize: 12, color: "var(--text-dim)" }}>ตาม พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562</div>
        </div>
        <span style={{ fontSize: 12, color: "var(--accent)", whiteSpace: "nowrap" }}>
          {open ? "ย่อ" : "อ่านรายละเอียด"} <i className={`fa-solid fa-chevron-${open ? "up" : "down"}`} />
        </span>
      </div>
      {open && (
        <div style={{ padding: "4px 14px 14px" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 10, marginTop: 8 }}>
            {items.map(it => (
              <div key={it.label} style={{ display: "flex", gap: 10, padding: "10px 12px", borderRadius: 10, background: "var(--surface)" }}>
                <div style={{ width: 28, height: 28, borderRadius: 8, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
                  color: it.color, background: "var(--card, #fff)", border: "1px solid var(--border)", fontSize: 13 }}>
                  <i className={`fa-solid ${it.icon}`} />
                </div>
                <div style={{ fontSize: 12.5, lineHeight: 1.6, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 12, color: "var(--text-dim)", marginBottom: 1 }}>{it.label}</div>
                  <div>{it.body}</div>
                </div>
              </div>
            ))}
          </div>
          {notice.extra && (
            <div style={{ marginTop: 10, padding: "8px 12px", borderRadius: 10, background: "var(--warn-soft)", color: "var(--text)", fontSize: 12.5 }}>
              <i className="fa-solid fa-triangle-exclamation" style={{ color: "var(--warn)", marginRight: 6 }} />{notice.extra}
            </div>
          )}
          <div style={{ marginTop: 10, fontSize: 12, color: "var(--text-dim)", display: "flex", alignItems: "center", gap: 6 }}>
            <i className="fa-solid fa-bullhorn" style={{ color: "var(--primary)" }} /> โปรดแจ้งให้เจ้าของบัตรทราบก่อนเสียบบัตรทุกครั้ง
          </div>
        </div>
      )}
    </div>
  );
}

function IdCardPanel({ reader, notice }) {
  const { enabled, setEnabled, state, error, readAgain } = reader;
  if (!enabled) {
    return (
      <>
        <IdCardNotice notice={notice} />
        <button className="btn btn-ghost btn-sm" style={{ marginBottom: 16 }} onClick={() => setEnabled(true)}>
          💳 กรอกจากบัตรประชาชน (เครื่องอ่านบัตร)
        </button>
      </>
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
    <>
    <IdCardNotice notice={notice} />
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
    </>
  );
}
