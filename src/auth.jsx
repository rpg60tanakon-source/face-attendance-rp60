/* ===== บัญชีผู้ใช้ + สิทธิ์ (Supabase Auth + ตาราง staff — migration-phase-g) =====
   super = ผู้ดูแลสูงสุด · teacher = ครู (ตาม perms) · monitor = หัวหน้าห้อง (เช็คชื่อห้องตัวเองเท่านั้น)
   รหัส admin เดิมใน config.js ยังใช้ได้ชั่วคราว (legacy) จนกว่าจะล็อกฐานข้อมูลในก้อนที่ 2 */

const STAFF_DOMAIN = "rp60.invalid"; // Supabase Auth ต้องใช้อีเมล → เติมต่อท้ายชื่อผู้ใช้ให้เอง (ไม่ส่งเมลจริง)
const STAFF_ROLES = { super: "ผู้ดูแลสูงสุด", teacher: "ครู", monitor: "หัวหน้าห้อง" };
const STAFF_PERMS = [
  { key: "attendance", label: "เช็คชื่อและรายงาน", desc: "สแกนหน้าเช็คชื่อ ดูรายงาน สุ่มนักเรียน" },
  { key: "students", label: "นักเรียนและรายวิชา", desc: "เพิ่ม แก้ ลบ เลื่อนชั้น" },
  { key: "exams", label: "ข้อสอบ", desc: "อัปโหลด ตั้งเวลา สลับข้อ กระดาษคำตอบ (วิชาของตัวเอง)" },
  { key: "results", label: "ผลสอบ", desc: "ดูและตรวจคะแนน (วิชาของตัวเอง)" },
  { key: "gov", label: "การสอบแข่งขัน", desc: "จัดลำดับคะแนนสอบ" },
];
// สิทธิ์ที่แต่ละหน้าต้องใช้ (หน้าที่ไม่อยู่ในนี้ = เปิดได้ทุกคน)
const PAGE_PERMS = {
  attendance: "scan", reports: "attendance", random: "attendance",
  "register-student": "students", students: "students", "register-subject": "students",
  "exam-manage": "exams", omr: "exams", "exam-results": "results",
  "gov-rank": "gov", users: "super",
};

function staffCan(staff, perm) {
  if (!perm) return true;
  if (!staff) return false;
  if (staff.role === "super") return true;
  if (perm === "super") return false;
  if (staff.role === "monitor") return perm === "scan";
  return (staff.perms || []).includes(perm === "scan" ? "attendance" : perm);
}

const LEGACY_ADMIN = { legacy: true, role: "super", username: "admin", full_name: "ผู้ดูแลระบบ (รหัสเดิม)", perms: [], active: true };

const Staff = {
  current: null, // ผู้ใช้ที่ล็อกอินอยู่ (App เป็นคนตั้งค่า)
  isSuper() { return !!this.current && this.current.role === "super"; },
  // ครูเห็นเฉพาะวิชาของตัวเอง → คืน id ของครู · null = เห็นทั้งหมด
  ownerScope() { return this.current && this.current.role !== "super" ? this.current.user_id : null; },
  builtinSubjects() { return this.isSuper() ? (window.EXAM_SUBJECTS_BUILTIN || []) : []; },

  // อ่านข้อมูลผู้ใช้จาก session ที่จำไว้ในเครื่อง · null = ไม่ได้ล็อกอิน/ถูกปิดบัญชี
  async load() {
    if (!sb) return null;
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return null;
    const { data, error } = await sb.from("staff").select("*").eq("user_id", session.user.id).maybeSingle();
    if (error) throw error;
    if (!data || !data.active) { await sb.auth.signOut({ scope: "local" }); return null; }
    return data;
  },
  async signIn(username, password) {
    const { error } = await sb.auth.signInWithPassword({ email: `${username.trim().toLowerCase()}@${STAFF_DOMAIN}`, password });
    if (error) {
      if (error.code === "invalid_credentials") throw new Error("ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง");
      if (error.status === 429) throw new Error("ลองหลายครั้งเกินไป รอสักครู่แล้วลองใหม่");
      throw new Error("เข้าสู่ระบบไม่สำเร็จ: " + error.message);
    }
    const staff = await this.load();
    if (!staff) throw new Error("บัญชีนี้ถูกปิดการใช้งาน ติดต่อผู้ดูแลสูงสุด");
    return staff;
  },
  // เปลี่ยนรหัสผ่านตัวเอง — ต้องรู้รหัสเดิม (กันคนอื่นมาเปลี่ยนตอนเปิดเครื่องทิ้งไว้)
  async changePassword(oldPw, newPw) {
    await this.signIn(this.current.username, oldPw);
    const { error } = await sb.auth.updateUser({ password: newPw });
    if (error) throw new Error(error.code === "same_password" ? "รหัสใหม่ต้องไม่ซ้ำรหัสเดิม" : "เปลี่ยนรหัสผ่านไม่สำเร็จ: " + error.message);
  },
  async list() {
    const { data, error } = await sb.from("staff").select("*").order("created_at");
    if (error) throw error;
    return data;
  },
  // เพิ่ม/แก้ผู้ใช้ ผ่าน Edge Function staff-admin (ตรวจสิทธิ์ที่เซิร์ฟเวอร์)
  async admin(action, body) {
    const { data, error } = await sb.functions.invoke("staff-admin", { body: { action, ...body } });
    if (!error) return data;
    let msg = "";
    try { msg = (await error.context.json()).error; } catch (e) { /* ไม่ใช่ JSON */ }
    throw new Error(msg || "ติดต่อระบบจัดการผู้ใช้ไม่ได้ (ตรวจว่าสร้าง Edge Function staff-admin แล้ว)");
  },
};

// ผู้ใช้ปัจจุบัน + เข้า/ออกระบบ
function useStaff(showToast) {
  const [staff, setState] = React.useState(() => sessionStorage.getItem("isAdmin") === "1" ? LEGACY_ADMIN : null);
  const [loading, setLoading] = React.useState(!staff);
  Staff.current = staff;
  const setStaff = (s) => { Staff.current = s; setState(s); };
  const lastCheck = React.useRef(Date.now());

  React.useEffect(() => {
    if (!staff) {
      Staff.load().then(s => { if (s) setStaff(s); })
        .catch(e => showToast("ตรวจสอบบัญชีไม่สำเร็จ ลองรีเฟรชหน้า: " + (e.message || ""), "error"))
        .finally(() => setLoading(false));
    }
    if (!sb) return;
    // ออกจากระบบในแท็บอื่น / session หมดอายุ
    const { data } = sb.auth.onAuthStateChange((ev, session) => {
      const cur = Staff.current;
      if (ev === "SIGNED_OUT" && cur && !cur.legacy) setStaff(null);
      // ล็อกอินเป็นคนอื่นในอีกแท็บ (ทุกแท็บใช้บัญชีเดียวกัน) → เปลี่ยนตาม ไม่ให้หน้าจอค้างเป็นคนเก่า
      // setTimeout: ห้ามเรียก supabase ใน callback นี้โดยตรง (ล็อกค้าง)
      else if (session && cur && !cur.legacy && session.user.id !== cur.user_id)
        setTimeout(() => Staff.load().then(setStaff).catch(() => {}), 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // สิทธิ์ถูกแก้/บัญชีถูกปิด → มีผลเมื่อเปลี่ยนหน้า (ตรวจไม่ถี่กว่า 1 นาที)
  const recheck = () => {
    if (!Staff.current || Staff.current.legacy || Date.now() - lastCheck.current < 60000) return;
    lastCheck.current = Date.now();
    Staff.load().then(s => {
      if (!s && Staff.current) showToast("บัญชีถูกปิดการใช้งาน หรือต้องล็อกอินใหม่", "error");
      setStaff(s);
    }).catch(() => {}); // เน็ตสะดุด = ใช้สิทธิ์เดิม
  };
  const signedIn = (s) => {
    if (s.legacy) sessionStorage.setItem("isAdmin", "1"); else sessionStorage.removeItem("isAdmin");
    lastCheck.current = Date.now();
    setStaff(s);
  };
  const signOut = async () => {
    const legacy = Staff.current && Staff.current.legacy;
    sessionStorage.removeItem("isAdmin");
    setStaff(null);
    if (sb && !legacy) await sb.auth.signOut({ scope: "local" });
  };
  return { staff, loading, signedIn, signOut, recheck };
}

function LoginModal({ open, onClose, onSuccess, showToast }) {
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setUsername(""); setPassword(""); } }, [open]);

  const submit = async () => {
    if (busy) return;
    if (!username.trim() || !password) { showToast("กรุณากรอกชื่อผู้ใช้และรหัสผ่าน", "error"); return; }
    if (username === window.ADMIN_USERNAME && password === window.ADMIN_PASSWORD) { onSuccess(LEGACY_ADMIN); return; }
    setBusy(true);
    try { onSuccess(await Staff.signIn(username, password)); }
    catch (e) { showToast(e.message, "error"); }
    setBusy(false);
  };
  const enter = e => e.key === "Enter" && submit();

  return (
    <Modal open={open} onClose={onClose} title="🔒 เข้าสู่ระบบ">
      <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--text-dim)", lineHeight: 1.7 }}>
        สำหรับครูและหัวหน้าห้อง · เครื่องนี้จะจำไว้จนกว่าจะกดออกจากระบบ · นักเรียนเข้าสอบไม่ต้องล็อกอิน
      </p>
      <div className="field" style={{ marginBottom: 14 }}>
        <label>ชื่อผู้ใช้</label>
        <input className="input" autoComplete="username" autoCapitalize="none" value={username} autoFocus
          onChange={e => setUsername(e.target.value)} onKeyDown={enter} />
      </div>
      <div className="field" style={{ marginBottom: 20 }}>
        <label>รหัสผ่าน</label>
        <input className="input" type="password" autoComplete="current-password" value={password}
          onChange={e => setPassword(e.target.value)} onKeyDown={enter} />
      </div>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button className="btn btn-ghost" onClick={onClose}>ยกเลิก</button>
        <button className="btn btn-primary" onClick={submit} disabled={busy}>{busy ? "กำลังตรวจสอบ..." : "🔓 เข้าสู่ระบบ"}</button>
      </div>
    </Modal>
  );
}

function ChangePasswordModal({ open, onClose, showToast }) {
  const [f, setF] = React.useState({ old: "", pw: "", again: "" });
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) setF({ old: "", pw: "", again: "" }); }, [open]);
  const save = async () => {
    if (f.pw.length < 8) { showToast("รหัสผ่านใหม่ต้องยาวอย่างน้อย 8 ตัวอักษร", "error"); return; }
    if (f.pw !== f.again) { showToast("รหัสผ่านใหม่สองช่องไม่ตรงกัน", "error"); return; }
    setBusy(true);
    try { await Staff.changePassword(f.old, f.pw); showToast("เปลี่ยนรหัสผ่านแล้ว", "success"); onClose(); }
    catch (e) { showToast(e.message, "error"); }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} title="🔑 เปลี่ยนรหัสผ่าน">
      {[["old", "รหัสผ่านเดิม", "current-password"], ["pw", "รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)", "new-password"], ["again", "รหัสผ่านใหม่อีกครั้ง", "new-password"]].map(([k, label, ac]) => (
        <div className="field" key={k} style={{ marginBottom: 14 }}>
          <label>{label}</label>
          <input className="input" type="password" autoComplete={ac} value={f[k]} onChange={e => setF(x => ({ ...x, [k]: e.target.value }))} />
        </div>
      ))}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button className="btn btn-ghost" onClick={onClose}>ยกเลิก</button>
        <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? "กำลังบันทึก..." : "💾 บันทึก"}</button>
      </div>
    </Modal>
  );
}

// หุ้มหน้าที่ต้องมีสิทธิ์
function PageGate({ perm, staff, loading, onLoginClick, children }) {
  if (staffCan(staff, perm)) return children;
  if (loading) return <LoadingSpinner text="กำลังตรวจสอบบัญชี..." />;
  return (
    <div className="page-enter" style={{ maxWidth: 600, margin: "0 auto", padding: "60px 20px" }}>
      <Card style={{ textAlign: "center" }}>
        <div style={{ fontSize: 64, marginBottom: 16 }}>🔒</div>
        <h2 style={{ margin: "0 0 8px", fontSize: 20 }}>{staff ? "บัญชีนี้ไม่มีสิทธิ์ใช้หน้านี้" : "ต้องเข้าสู่ระบบก่อน"}</h2>
        <p style={{ color: "var(--text-dim)", margin: "0 0 20px", fontSize: 14 }}>
          {staff ? "ถ้าจำเป็นต้องใช้ ให้แจ้งผู้ดูแลสูงสุดเพิ่มสิทธิ์" : "หน้านี้สำหรับผู้ที่มีบัญชีผู้ใช้เท่านั้น"}
        </p>
        {!staff && <button className="btn btn-primary" onClick={onLoginClick}>🔓 เข้าสู่ระบบ</button>}
      </Card>
    </div>
  );
}
