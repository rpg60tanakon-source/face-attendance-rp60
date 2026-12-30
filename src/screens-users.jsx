/* ===== จัดการผู้ใช้ (ผู้ดูแลสูงสุดเท่านั้น) ===== */
function randomPassword() {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789"; // ตัดตัวที่อ่านสับสน (i l o 0 1)
  let out = "";
  while (out.length < 10) {
    const n = crypto.getRandomValues(new Uint8Array(1))[0];
    if (n < 248) out += abc[n % 31]; // 248 = 31×8 → ทุกตัวมีโอกาสเท่ากัน
  }
  return out;
}

function ScreenUsers({ staff: me, showToast }) {
  const [users, setUsers] = React.useState(null);
  const [rooms, setRooms] = React.useState([]);
  const [form, setForm] = React.useState(null);   // null = ปิด · มี user_id = แก้ไข
  const [pw, setPw] = React.useState(null);       // { user, password }
  const [created, setCreated] = React.useState(null); // แสดงรหัสครั้งเดียวหลังเพิ่ม/ตั้งใหม่
  const [busy, setBusy] = React.useState(false);
  const [filter, setFilter] = React.useState("");
  const [err, setErr] = React.useState("");       // สาเหตุที่บันทึกไม่ได้ แสดงค้างในหน้าต่าง
  const [thaiKey, setThaiKey] = React.useState(false); // พิมพ์ชื่อผู้ใช้เป็นภาษาไทย
  React.useEffect(() => { setErr(""); setThaiKey(false); }, [!!form, !!pw]);

  const load = async () => {
    try { setUsers(await Staff.list()); }
    catch (e) { setUsers([]); showToast("โหลดรายชื่อผู้ใช้ไม่สำเร็จ: " + (e.message || ""), "error"); }
  };
  React.useEffect(() => {
    if (me.legacy) return;
    load();
    DB.getStudentsLight().then(s => setRooms([...new Set(s.map(x => x.room).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "th", { numeric: true })))).catch(() => {});
  }, []);

  if (me.legacy) return (
    <div className="page-enter" style={{ maxWidth: 700, margin: "0 auto", padding: "32px 20px" }}>
      <PageHeader title="จัดการผู้ใช้" />
      <EmptyState icon="👤" title="ต้องล็อกอินด้วยบัญชีผู้ดูแลสูงสุดของตัวเอง"
        description="ตอนนี้ใช้รหัสผู้ดูแลเดิมอยู่ ให้ออกจากระบบ แล้วเข้าสู่ระบบด้วยชื่อผู้ใช้ส่วนตัว" />
    </div>
  );
  if (!users) return <LoadingSpinner text="กำลังโหลดผู้ใช้..." />;

  const run = async (fn) => {
    setBusy(true); setErr("");
    try { await fn(); await load(); return true; }
    catch (e) { setErr(e.message); showToast(e.message, "error"); return false; }
    finally { setBusy(false); }
  };
  const openNew = () => setForm({ username: "", full_name: "", role: "teacher", perms: ["attendance", "exams", "results"], room: "", password: randomPassword() });
  const save = async () => {
    if (!form.full_name.trim()) { setErr("กรุณากรอกชื่อ-นามสกุล"); return; }
    if (!form.user_id && !/^[a-z0-9][a-z0-9._-]{2,29}$/.test(form.username)) { setErr("ชื่อผู้ใช้ต้องเป็นภาษาอังกฤษหรือตัวเลข 3–30 ตัว เช่น m41 (ห้ามเว้นวรรค)"); return; }
    if (!form.user_id && form.password.length < 8) { setErr("รหัสผ่านต้องยาวอย่างน้อย 8 ตัว"); return; }
    if (form.role === "monitor" && !form.room) { setErr("กรุณาเลือกห้องของหัวหน้าห้อง"); return; }
    if (form.role === "teacher" && !form.perms.length && !confirm("ยังไม่ได้ติ๊กสิทธิ์ ครูคนนี้จะเปิดหน้าไหนไม่ได้เลย ต้องการบันทึกหรือไม่?")) return;
    if (form.user_id) {
      if (await run(() => Staff.admin("update", form))) { setForm(null); showToast("บันทึกแล้ว", "success"); }
      return;
    }
    if (await run(() => Staff.admin("create", form))) {
      setCreated({ username: form.username.trim().toLowerCase(), password: form.password, name: form.full_name });
      setForm(null);
    }
  };
  const toggleActive = (u) => {
    if (u.active && !confirm(`ปิดการใช้งานบัญชีของ ${u.full_name} หรือไม่?\nคนนี้จะเข้าระบบไม่ได้ แต่ข้อมูลที่เคยทำไว้ไม่หาย`)) return;
    run(() => Staff.admin("update", { ...u, active: !u.active }));
  };
  const savePw = async () => {
    if (await run(() => Staff.admin("password", { user_id: pw.user.user_id, password: pw.password }))) {
      setCreated({ username: pw.user.username, password: pw.password, name: pw.user.full_name });
      setPw(null);
    }
  };
  const set = patch => setForm(f => ({ ...f, ...patch }));
  const shown = users.filter(u => !filter || u.role === filter);
  const errBox = err && (
    <div role="alert" style={{ margin: "12px 0", padding: "10px 14px", borderRadius: 10, fontSize: 14, fontWeight: 600,
      background: "var(--danger-soft)", color: "var(--danger)", border: "1px solid var(--danger)" }}>⚠️ {err}</div>
  );
  const pwInput = (value, onChange) => (
    <div style={{ display: "flex", gap: 8 }}>
      <input className="input mono" value={value} onChange={e => onChange(e.target.value)} aria-label="รหัสผ่าน" />
      <button className="btn btn-ghost" onClick={() => onChange(randomPassword())}>🎲 สุ่ม</button>
    </div>
  );

  return (
    <div className="page-enter" style={{ maxWidth: 900, margin: "0 auto", padding: "32px 20px" }}>
      <PageHeader title="จัดการผู้ใช้" subtitle={`ใช้งานอยู่ ${users.filter(u => u.active).length} บัญชี`}
        actions={<button className="btn btn-primary" onClick={openNew}>➕ เพิ่มผู้ใช้</button>} />

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        {[["", "ทั้งหมด"], ...Object.entries(STAFF_ROLES)].map(([k, label]) => (
          <button key={k} className={`btn btn-sm ${filter === k ? "btn-primary" : "btn-ghost"}`} onClick={() => setFilter(k)}>
            {label} ({k ? users.filter(u => u.role === k).length : users.length})
          </button>
        ))}
      </div>

      <div style={{ display: "grid", gap: 10 }}>
        {shown.map(u => (
          <Card key={u.user_id} style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", padding: 16, opacity: u.active ? 1 : 0.6 }}>
            <div style={{ fontSize: 26 }}>{{ super: "👑", teacher: "👩‍🏫", monitor: "🎒" }[u.role]}</div>
            <div style={{ flex: 1, minWidth: 200 }}>
              <div style={{ fontWeight: 600, fontSize: 15 }}>
                {u.full_name}{u.user_id === me.user_id && " (คุณ)"}
                {!u.active && <span className="chip" style={{ marginLeft: 8, color: "var(--danger)" }}>ปิดการใช้งาน</span>}
              </div>
              <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 4, lineHeight: 1.7 }}>
                <span className="mono">{u.username}</span> · {STAFF_ROLES[u.role]}{u.room && ` ${u.room}`}
                {u.role === "teacher" && <> · {STAFF_PERMS.filter(p => u.perms.includes(p.key)).map(p => p.label).join(", ") || "ยังไม่มีสิทธิ์"}</>}
              </div>
            </div>
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setForm({ ...u, room: u.room || "" })}>✏️ แก้ไข</button>
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setPw({ user: u, password: randomPassword() })}>🔑 ตั้งรหัสใหม่</button>
            {u.user_id !== me.user_id && (
              <button className="btn btn-ghost btn-sm" disabled={busy} style={{ color: u.active ? "var(--danger)" : "var(--success)" }}
                onClick={() => toggleActive(u)}>{u.active ? "ปิดการใช้งาน" : "เปิดใช้งาน"}</button>
            )}
          </Card>
        ))}
      </div>

      {/* portal: ให้หน้าต่างลอยเต็มจอ ไม่ติดกรอบของหน้า (.page-enter มี transform) */}
      {ReactDOM.createPortal(<>
      <Modal open={!!form} onClose={() => setForm(null)} title={form && form.user_id ? "✏️ แก้ไขผู้ใช้" : "➕ เพิ่มผู้ใช้"}>
        {form && (
          <>
            <div className="field" style={{ marginBottom: 14 }}>
              <label>ชื่อ-นามสกุล</label>
              <input className="input" value={form.full_name} onChange={e => set({ full_name: e.target.value })} />
            </div>
            <div className="field" style={{ marginBottom: 14 }}>
              <label>ชื่อผู้ใช้ (ภาษาอังกฤษหรือตัวเลข 3–30 ตัว)</label>
              <input className="input mono" value={form.username} disabled={!!form.user_id} autoCapitalize="none"
                onChange={e => {
                  setThaiKey(/[\u0E00-\u0E7F]/.test(e.target.value));
                  set({ username: e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, "") });
                }} />
              {thaiKey && <span style={{ fontSize: 13, color: "var(--danger)" }}>⌨️ แป้นพิมพ์เป็นภาษาไทยอยู่ กรุณาเปลี่ยนเป็นภาษาอังกฤษ</span>}
            </div>
            {!form.user_id && (
              <div className="field" style={{ marginBottom: 14 }}>
                <label>รหัสผ่านเริ่มต้น (อย่างน้อย 8 ตัว)</label>
                {pwInput(form.password, v => set({ password: v }))}
              </div>
            )}
            <div className="field" style={{ marginBottom: 14 }}>
              <label>ระดับ</label>
              <select className="select" value={form.role} disabled={form.user_id === me.user_id} onChange={e => set({ role: e.target.value })}>
                <option value="teacher">ครู — กำหนดสิทธิ์เอง</option>
                <option value="monitor">หัวหน้าห้อง — เช็คชื่อห้องตัวเองเท่านั้น</option>
                <option value="super">ผู้ดูแลสูงสุด — ทำได้ทุกอย่าง</option>
              </select>
            </div>
            {form.role === "monitor" && (
              <div className="field" style={{ marginBottom: 14 }}>
                <label>ห้อง</label>
                <select className="select" value={form.room} onChange={e => set({ room: e.target.value })}>
                  <option value="">-- เลือกห้อง --</option>
                  {[...new Set([...rooms, form.room].filter(Boolean))].map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
            )}
            {form.role === "teacher" && (
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>สิทธิ์</div>
                {STAFF_PERMS.map(p => (
                  <label key={p.key} style={{ display: "flex", gap: 10, padding: "8px 0", cursor: "pointer", fontSize: 14, alignItems: "flex-start" }}>
                    <input type="checkbox" style={{ marginTop: 4 }} checked={form.perms.includes(p.key)}
                      onChange={e => set({ perms: e.target.checked ? [...form.perms, p.key] : form.perms.filter(k => k !== p.key) })} />
                    <span>{p.label}<br /><span style={{ fontSize: 12, color: "var(--text-dim)" }}>{p.desc}</span></span>
                  </label>
                ))}
              </div>
            )}
            {errBox}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button className="btn btn-ghost" onClick={() => setForm(null)}>ยกเลิก</button>
              <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? "กำลังบันทึก..." : "💾 บันทึก"}</button>
            </div>
          </>
        )}
      </Modal>

      <Modal open={!!pw} onClose={() => setPw(null)} title={pw ? `🔑 ตั้งรหัสใหม่ · ${pw.user.full_name}` : ""}>
        {pw && (
          <>
            {pwInput(pw.password, v => setPw(x => ({ ...x, password: v })))}
            {errBox}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
              <button className="btn btn-ghost" onClick={() => setPw(null)}>ยกเลิก</button>
              <button className="btn btn-primary" onClick={savePw} disabled={busy}>{busy ? "กำลังบันทึก..." : "💾 ใช้รหัสนี้"}</button>
            </div>
          </>
        )}
      </Modal>

      <Modal sticky open={!!created} onClose={() => setCreated(null)} title="✅ บัญชีพร้อมใช้งาน">
        {created && (
          <>
            <p style={{ margin: "0 0 12px", fontSize: 14, lineHeight: 1.7 }}>
              จดหรือคัดลอกให้ <strong>{created.name}</strong> ตอนนี้เลย ปิดหน้าต่างแล้วดูรหัสอีกไม่ได้ (ตั้งใหม่ได้)
            </p>
            <div className="mono" style={{ padding: 14, borderRadius: 10, background: "var(--surface)", border: "1px solid var(--border)", lineHeight: 2 }}>
              ชื่อผู้ใช้: {created.username}<br />รหัสผ่าน: {created.password}
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
              <button className="btn btn-ghost" onClick={() => navigator.clipboard.writeText(`ชื่อผู้ใช้: ${created.username}\nรหัสผ่าน: ${created.password}`)
                .then(() => showToast("คัดลอกแล้ว", "success"), () => showToast("คัดลอกไม่ได้ กรุณาจดเอง", "error"))}>📋 คัดลอก</button>
              <button className="btn btn-primary" onClick={() => setCreated(null)}>เสร็จแล้ว</button>
            </div>
          </>
        )}
      </Modal>
      </>, document.body)}
    </div>
  );
}

// ป้ายเจ้าของวิชาในหน้าจัดการข้อสอบ (ผู้ดูแลสูงสุดเปลี่ยนได้)
function SubjectOwner({ subject, staffList, onChanged, showToast }) {
  if (!staffList) return null;
  const change = async (e) => {
    const owner_id = e.target.value || null;
    try { await DB.updateExamSubject(subject.id, { owner_id }); onChanged(owner_id); showToast("เปลี่ยนเจ้าของวิชาแล้ว (ผลสอบย้ายตาม)", "success"); }
    catch (err) { showToast("เปลี่ยนเจ้าของไม่สำเร็จ: " + (err.message || ""), "error"); }
  };
  return (
    <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, fontSize: 12, color: "var(--text-dim)" }}>
      👤 เจ้าของวิชา
      <select className="select" style={{ width: "auto", padding: "4px 8px", fontSize: 12, height: 30 }} value={subject.owner_id || ""} onChange={change}>
        <option value="">ผู้ดูแลสูงสุดเท่านั้น</option>
        {staffList.filter(u => u.role !== "monitor" && (u.active || u.user_id === subject.owner_id))
          .map(u => <option key={u.user_id} value={u.user_id}>{u.full_name}</option>)}
      </select>
    </label>
  );
}
