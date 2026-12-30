/* ===== Student List / Management ===== */
function ScreenStudents({ onNavigate, showToast, isSuper, requireAdmin }) {
  const [students, setStudents] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [filterRoom, setFilterRoom] = React.useState("");
  const [onlyLeaving, setOnlyLeaving] = React.useState(false);
  const [rooms, setRooms] = React.useState([]);
  const [editStudent, setEditStudent] = React.useState(null);
  const [editForm, setEditForm] = React.useState({});
  const [saving, setSaving] = React.useState(false);

  // ---- เลื่อนชั้น + ปีการศึกษา ----
  const [showManage, setShowManage] = React.useState(false);
  const [yearInput, setYearInput] = React.useState(DB.currentYear());
  const [promoteFrom, setPromoteFrom] = React.useState("");
  const [promoteTo, setPromoteTo] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      await DB.loadCurrentYear();
      setYearInput(DB.currentYear());
      // รายชื่อแบบเบา (ไม่โหลดข้อมูลใบหน้า) — ห้องดึงจากรายชื่อเลย
      const s = await DB.getStudentsForList();
      setStudents(s);
      setRooms([...new Set(s.map(x => x.room).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "th", { numeric: true })));
    } catch (e) { showToast("โหลดข้อมูลไม่สำเร็จ", "error"); }
    setLoading(false);
  };

  React.useEffect(() => { loadData(); }, []);

  const saveYear = () => requireAdmin(async () => {
    const y = (yearInput || "").trim();
    if (!/^\d{4}$/.test(y)) { showToast("ปีการศึกษาต้องเป็นตัวเลข 4 หลัก (พ.ศ.) เช่น 2569", "error"); return; }
    setBusy(true);
    try { await DB.setCurrentYear(y); showToast(`ตั้งปีการศึกษาปัจจุบันเป็น ${y} แล้ว`, "success"); }
    catch (e) { showToast("บันทึกปีไม่สำเร็จ: " + (e.message || ""), "error"); }
    setBusy(false);
  });

  const doPromote = () => requireAdmin(async () => {
    const to = (promoteTo || "").trim();
    if (!promoteFrom) { showToast("เลือกห้องต้นทาง", "error"); return; }
    if (!to) { showToast("กรอกห้องปลายทาง", "error"); return; }
    if (promoteFrom === to) { showToast("ห้องต้นทางและปลายทางเหมือนกัน", "error"); return; }
    const count = students.filter(s => s.room === promoteFrom).length;
    if (!confirm(`เลื่อนนักเรียน ${count} คน จากห้อง "${promoteFrom}" → "${to}"?\n\nประวัติการเช็คชื่อ/ผลสอบเดิมจะไม่เปลี่ยน (บันทึกห้องเดิมไว้แล้ว)`)) return;
    setBusy(true);
    try {
      const moved = await DB.promoteRoom(promoteFrom, to);
      showToast(`เลื่อนชั้นสำเร็จ ${moved.length} คน`, "success");
      setPromoteFrom(""); setPromoteTo("");
      loadData();
    } catch (e) { showToast("เลื่อนชั้นไม่สำเร็จ: " + (e.message || ""), "error"); }
    setBusy(false);
  });

  const filtered = students.filter(s => {
    const matchSearch = !search || `${s.student_code} ${s.prefix}${s.first_name} ${s.last_name} ${s.room}`
      .toLowerCase().includes(search.toLowerCase());
    const matchRoom = !filterRoom || s.room === filterRoom;
    const matchLeaving = !onlyLeaving || s.leaving;
    return matchSearch && matchRoom && matchLeaving;
  });
  const leavingCount = students.filter(s => s.leaving).length;

  // นักเรียนที่คาดว่าจะลาออก: ไม่นับในยอดเช็คชื่อ/รายชื่อคนไม่มาเรียน (ยังสแกนหน้าเช็คชื่อได้ถ้ามา)
  const toggleLeaving = (st) => requireAdmin(async () => {
    const next = !st.leaving;
    if (!confirm(next
      ? `ทำเครื่องหมาย "คาดว่าจะลาออก" ให้ ${st.prefix || ""}${st.first_name} ${st.last_name} หรือไม่?\n\nจะไม่นับในยอดนักเรียนตอนเช็คชื่อ และไม่ขึ้นในรายชื่อคนไม่มาเรียน (ถ้ามาเรียนยังสแกนหน้าได้ตามปกติ)`
      : `ยกเลิก "คาดว่าจะลาออก" ของ ${st.prefix || ""}${st.first_name} ${st.last_name} หรือไม่?\n\nจะกลับมานับในยอดเช็คชื่อตามปกติ`)) return;
    try {
      await DB.updateStudent(st.id, { leaving: next });
      setStudents(list => list.map(x => x.id === st.id ? { ...x, leaving: next } : x));
      showToast(next ? "ทำเครื่องหมายคาดว่าจะลาออกแล้ว" : "ยกเลิกแล้ว — กลับมานับตามปกติ", "success");
    } catch (e) { showToast("บันทึกไม่สำเร็จ: " + (e.message || ""), "error"); }
  });

  const handleDelete = (id) => requireAdmin(async () => {
    if (!confirm("ต้องการลบนักเรียนนี้หรือไม่?")) return;
    try {
      await DB.deleteStudent(id);
      showToast("ลบนักเรียนสำเร็จ", "success");
      loadData();
    } catch (e) { showToast("ลบไม่สำเร็จ", "error"); }
  });

  const openEdit = (student) => requireAdmin(() => {
    setEditStudent(student);
    setEditForm({
      student_code: student.student_code,
      prefix: student.prefix,
      first_name: student.first_name,
      last_name: student.last_name,
      room: student.room,
      number: student.number,
    });
  });

  const handleUpdate = async () => {
    setSaving(true);
    try {
      await DB.updateStudent(editStudent.id, {
        ...editForm,
        number: parseInt(editForm.number),
      });
      showToast("อัพเดทสำเร็จ", "success");
      setEditStudent(null);
      loadData();
    } catch (e) { showToast("อัพเดทไม่สำเร็จ: " + e.message, "error"); }
    setSaving(false);
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="page-enter" style={{ maxWidth: 1000, margin: "0 auto", padding: "32px 20px" }}>
      <PageHeader
        title="รายชื่อนักเรียน"
        subtitle={`ทั้งหมด ${students.length} คน${leavingCount ? ` (คาดว่าจะลาออก ${leavingCount})` : ""} · ปีการศึกษา ${DB.currentYear()}`}
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-ghost" onClick={() => setShowManage(true)}>🎓 เลื่อนชั้น / ปีการศึกษา</button>
            <button className="btn btn-primary" onClick={() => onNavigate("register-student")}>+ เพิ่มนักเรียน</button>
          </div>
        }
      />

      {/* Modal: เลื่อนชั้น + ปีการศึกษา */}
      <Modal open={showManage} onClose={() => setShowManage(false)} title="🎓 เลื่อนชั้น / ปีการศึกษา">
        {/* ปีการศึกษา — มีผลกับทุกคน จึงให้เฉพาะผู้ดูแลสูงสุด */}
        {isSuper && <div style={{ marginBottom: 20 }}>
          <h3 style={{ margin: "0 0 6px", fontSize: 15, fontWeight: 600 }}>ปีการศึกษาปัจจุบัน</h3>
          <p style={{ margin: "0 0 10px", fontSize: 12, color: "var(--text-dim)" }}>
            การเช็คชื่อและการสอบใหม่จะถูกบันทึกเป็นปีนี้ (เปลี่ยนตอนขึ้นปีการศึกษาใหม่)
          </p>
          <div style={{ display: "flex", gap: 8 }}>
            <input className="input" style={{ maxWidth: 160 }} placeholder="เช่น 2569"
              value={yearInput} onChange={e => setYearInput(e.target.value)} />
            <button className="btn btn-primary" onClick={saveYear} disabled={busy}>บันทึกปี</button>
          </div>
        </div>}

        <div style={{ borderTop: "1px solid var(--border)", margin: "16px 0" }} />

        {/* เลื่อนชั้น */}
        <div>
          <h3 style={{ margin: "0 0 6px", fontSize: 15, fontWeight: 600 }}>เลื่อนชั้นนักเรียนทั้งห้อง</h3>
          <p style={{ margin: "0 0 12px", fontSize: 12, color: "var(--text-dim)" }}>
            ย้ายนักเรียนทั้งห้องไปห้องใหม่ (เช่น ม.4/2 → ม.5/2) — ประวัติเช็คชื่อ/ผลสอบเดิมไม่กระทบ
          </p>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
            <div className="field" style={{ minWidth: 130 }}>
              <label>จากห้อง</label>
              <select className="select" value={promoteFrom} onChange={e => setPromoteFrom(e.target.value)}>
                <option value="">-- เลือก --</option>
                {rooms.map(r => {
                  const n = students.filter(s => s.room === r).length;
                  return <option key={r} value={r}>{r} ({n} คน)</option>;
                })}
              </select>
            </div>
            <div style={{ paddingBottom: 12, fontSize: 18 }}>→</div>
            <div className="field" style={{ minWidth: 130 }}>
              <label>ไปห้อง</label>
              <input className="input" placeholder="เช่น ม.5/2" value={promoteTo}
                onChange={e => setPromoteTo(e.target.value)} />
            </div>
            <button className="btn btn-accent" style={{ marginBottom: 0 }} onClick={doPromote} disabled={busy}>
              🎓 เลื่อนชั้น
            </button>
          </div>
        </div>
      </Modal>

      {/* Filters */}
      <Card style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <div className="field" style={{ flex: 1, minWidth: 200 }}>
            <label>ค้นหา</label>
            <input className="input" placeholder="ค้นหาชื่อ, รหัส, ห้อง..."
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <div className="field" style={{ minWidth: 140 }}>
            <label>กรองตามห้อง</label>
            <select className="select" value={filterRoom} onChange={e => setFilterRoom(e.target.value)}>
              <option value="">ทั้งหมด</option>
              {rooms.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, alignSelf: "flex-end", paddingBottom: 12, cursor: "pointer" }}>
            <input type="checkbox" checked={onlyLeaving} onChange={e => setOnlyLeaving(e.target.checked)} />
            🚪 เฉพาะคาดว่าจะลาออก ({leavingCount})
          </label>
        </div>
      </Card>

      {/* Student list */}
      {filtered.length === 0 ? (
        <EmptyState
          icon="👥"
          title="ไม่พบนักเรียน"
          description={students.length === 0 ? "ยังไม่มีนักเรียนในระบบ" : "ไม่พบผลลัพธ์ที่ค้นหา"}
          action={students.length === 0 && (
            <button className="btn btn-primary" onClick={() => onNavigate("register-student")}>
              + ลงทะเบียนนักเรียนคนแรก
            </button>
          )}
        />
      ) : (
        <Card style={{ padding: 0, overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--border)", background: "var(--surface)" }}>
                <th style={thStyle}>รูป</th>
                <th style={thStyle}>รหัส</th>
                <th style={thStyle}>ชื่อ-นามสกุล</th>
                <th style={thStyle}>ห้อง</th>
                <th style={thStyle}>เลขที่</th>
                <th style={thStyle}>Face</th>
                <th style={thStyle}>จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(s => (
                <tr key={s.id} style={{ borderBottom: "1px solid var(--border)", background: s.leaving ? "var(--surface)" : undefined, opacity: s.leaving ? 0.7 : 1 }}>
                  <td style={tdStyle}>
                    {s.photo_url ? (
                      <img src={s.photo_url} style={{
                        width: 40, height: 40, borderRadius: 8, objectFit: "cover",
                      }} />
                    ) : (
                      <div style={{
                        width: 40, height: 40, borderRadius: 8,
                        background: "var(--surface-strong)",
                        display: "flex", alignItems: "center", justifyContent: "center",
                        fontSize: 18,
                      }}>👤</div>
                    )}
                  </td>
                  <td style={tdStyle}>
                    <span className="mono" style={{ fontSize: 13 }}>{s.student_code}</span>
                  </td>
                  <td style={tdStyle}>
                    {s.prefix}{s.first_name} {s.last_name}
                    {s.leaving && <span className="chip" style={{ marginLeft: 6, background: "var(--warn-soft, #fff4e0)", color: "var(--warn, #b26a00)", fontSize: 11 }}>🚪 คาดว่าจะลาออก</span>}
                  </td>
                  <td style={tdStyle}>{s.room}</td>
                  <td style={tdStyle}>{s.number}</td>
                  <td style={tdStyle}>
                    <span className="chip" style={{
                      background: s.face_count > 0 ? "var(--success-soft)" : "var(--danger-soft)",
                      color: s.face_count > 0 ? "var(--success)" : "var(--danger)",
                      borderColor: s.face_count > 0 ? "rgba(74,222,128,0.3)" : "rgba(255,107,138,0.3)",
                    }}>
                      {s.face_count > 0 ? `✓ ${s.face_count} รูป` : "✗ ยังไม่มี"}
                    </span>
                  </td>
                  <td style={tdStyle}>
                    <div style={{ display: "flex", gap: 4 }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => toggleLeaving(s)}
                        title={s.leaving ? "ยกเลิก คาดว่าจะลาออก" : "ทำเครื่องหมาย คาดว่าจะลาออก"}
                        style={s.leaving ? { color: "var(--warn, #b26a00)", fontWeight: 700 } : undefined}>🚪{s.leaving ? " ยกเลิก" : ""}</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => openEdit(s)}>✏️</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => handleDelete(s.id)}
                        style={{ color: "var(--danger)" }}>🗑️</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Edit Modal */}
      <Modal open={!!editStudent} onClose={() => setEditStudent(null)} title="แก้ไขข้อมูลนักเรียน">
        {editStudent && (
          <div>
            <div className="field" style={{ marginBottom: 14 }}>
              <label>รหัสนักเรียน</label>
              <input className="input" value={editForm.student_code}
                onChange={e => setEditForm(f => ({ ...f, student_code: e.target.value }))} />
            </div>
            <div className="field" style={{ marginBottom: 14 }}>
              <label>คำนำหน้า</label>
              <select className="select" value={editForm.prefix}
                onChange={e => setEditForm(f => ({ ...f, prefix: e.target.value }))}>
                {["เด็กชาย","เด็กหญิง","นาย","นางสาว"].map(p =>
                  <option key={p} value={p}>{p}</option>
                )}
              </select>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 14 }}>
              <div className="field">
                <label>ชื่อ</label>
                <input className="input" value={editForm.first_name}
                  onChange={e => setEditForm(f => ({ ...f, first_name: e.target.value }))} />
              </div>
              <div className="field">
                <label>นามสกุล</label>
                <input className="input" value={editForm.last_name}
                  onChange={e => setEditForm(f => ({ ...f, last_name: e.target.value }))} />
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 20 }}>
              <div className="field">
                <label>ห้อง</label>
                <input className="input" value={editForm.room}
                  onChange={e => setEditForm(f => ({ ...f, room: e.target.value }))} />
              </div>
              <div className="field">
                <label>เลขที่</label>
                <input className="input" type="number" value={editForm.number}
                  onChange={e => setEditForm(f => ({ ...f, number: e.target.value }))} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button className="btn btn-ghost" onClick={() => setEditStudent(null)}>ยกเลิก</button>
              <button className="btn btn-primary" onClick={handleUpdate} disabled={saving}>
                {saving ? "กำลังบันทึก..." : "💾 บันทึก"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

const thStyle = { padding: "12px 14px", textAlign: "left", fontSize: 12, color: "var(--text-dim)", textTransform: "uppercase", letterSpacing: "0.04em", fontWeight: 600 };
const tdStyle = { padding: "10px 14px", verticalAlign: "middle" };
