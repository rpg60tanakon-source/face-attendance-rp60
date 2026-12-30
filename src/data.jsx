/* ===== Data Layer ===== */
const SUPABASE_CONFIGURED = window.SUPABASE_URL && window.SUPABASE_URL !== "YOUR_SUPABASE_URL";
const sb = SUPABASE_CONFIGURED
  ? supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY)
  : null;

const _fallbackYear = () => String(new Date().getFullYear() + 543); // ค.ศ. -> พ.ศ.
let _currentYear = null;

// สถานที่เรียน (เลือกตอนเช็คชื่อ → attendance.location) — เพิ่ม/แก้ชื่อได้ที่นี่จุดเดียว
const LEARNING_LOCATIONS = [
  "ห้องคอมพิวเตอร์ 1",
  "ห้องคอมพิวเตอร์ 2",
  "ห้องคอมพิวเตอร์ 3",
  "ห้องคอมพิวเตอร์ 4",
  "ห้องคอมพิวเตอร์พระราชทาน",
];

// เลขที่/รหัสสอบในผลสอบ (exam_results.student_number เป็น TEXT ตั้งแต่ phase F)
// เลขสั้น ≤ 3 หลัก = เลขที่ในห้อง → ตัด 0 นำหน้า (05 = 5) · ยาวกว่านั้น = รหัสสอบ เก็บตามที่พิมพ์ (01001)
function normExamNo(v) {
  const s = String(v ?? "").trim();
  if (!s) return null;
  return /^\d{1,3}$/.test(s) ? String(parseInt(s, 10)) : s;
}

// รูปใบหน้าอยู่ใน bucket แบบปิด (migration-phase-h) → แปลง photo_url ที่เก็บไว้เป็นลิงก์ชั่วคราวตอนโหลด
// ใช้ได้เฉพาะคนที่ล็อกอินและมีสิทธิ์เห็นนักเรียนคนนั้น · จำลิงก์ไว้ในหน้า ไม่ขอซ้ำ
const PHOTO_BUCKET = "face-photos", PHOTO_HOURS = 8;
const _photoCache = new Map(); // path -> { url, exp }
const _photoPath = (url) => {
  const tail = String(url || "").split(`/${PHOTO_BUCKET}/`)[1];
  return tail ? decodeURIComponent(tail.split("?")[0]) : null;
};
// rows: แถวที่มี photo_url โดยตรง · แก้ค่าในแถวเดิมแล้วคืนกลับ · ขอลิงก์ไม่ได้ = ไม่มีรูป (ข้อมูลอื่นยังแสดง)
async function signPhotos(rows) {
  const list = rows.filter(r => r && r.photo_url);
  const now = Date.now();
  const need = [...new Set(list.map(r => _photoPath(r.photo_url)))].filter(p => p && !((_photoCache.get(p) || {}).exp > now));
  try {
    for (let i = 0; i < need.length; i += 500) {
      const { data, error } = await sb.storage.from(PHOTO_BUCKET).createSignedUrls(need.slice(i, i + 500), PHOTO_HOURS * 3600);
      if (error) throw error;
      data.forEach(d => { if (d.signedUrl) _photoCache.set(d.path, { url: d.signedUrl, exp: now + (PHOTO_HOURS - 1) * 3600000 }); });
    }
  } catch (e) { console.error("โหลดลิงก์รูปไม่สำเร็จ:", e); }
  list.forEach(r => { r.photo_url = (_photoCache.get(_photoPath(r.photo_url)) || {}).url || null; });
  return rows;
}

const DB = {
  // ดึงทุกแถว — Supabase คืนได้ครั้งละไม่เกิน 1000 แถว จึงแบ่งหน้า (query ต้องเรียงลำดับคงที่)
  async _all(makeQuery) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await makeQuery().range(from, from + 999);
      if (error) throw error;
      out.push(...data);
      if (data.length < 1000) return out;
    }
  },

  isConfigured() { return SUPABASE_CONFIGURED; },

  // ---------- ปีการศึกษา (app_settings) ----------
  async loadCurrentYear() {
    if (!sb) { _currentYear = _fallbackYear(); return _currentYear; }
    try {
      const { data } = await sb.from("app_settings").select("value").eq("key", "current_academic_year");
      _currentYear = (data && data[0] && data[0].value) || _fallbackYear();
    } catch (e) { _currentYear = _fallbackYear(); }
    return _currentYear;
  },
  currentYear() { return _currentYear || _fallbackYear(); },
  async setCurrentYear(year) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { error } = await sb.from("app_settings")
      .upsert({ key: "current_academic_year", value: String(year) }, { onConflict: "key" });
    if (error) throw error;
    _currentYear = String(year);
  },

  // ---------- Students ----------
  async getStudents() {
    if (!sb) return [];
    const { data, error } = await sb.from("students").select("*").order("room").order("number");
    if (error) throw error;
    return signPhotos(data);
  },
  // รายชื่อแบบเบา (ไม่มีข้อมูลใบหน้า ~13KB/คน) — ใช้แสดงชื่อ/รูป/รายการห้อง
  // หน้ารายชื่อนักเรียน: ไม่มีข้อมูลใบหน้า มีแค่จำนวนรูป (face_count คอลัมน์คำนวณ — migration-phase-d)
  async getStudentsForList() {
    if (!sb) return [];
    return signPhotos(await this._all(() => sb.from("students")
      .select("id, student_code, prefix, first_name, last_name, room, number, photo_url, face_count, leaving")
      .order("room").order("number").order("id")));
  },
  async getStudentsLight() {
    if (!sb) return [];
    const { data, error } = await sb.from("students")
      .select("id, student_code, prefix, first_name, last_name, room, number, photo_url, leaving")
      .order("room").order("number");
    if (error) throw error;
    return signPhotos(data);
  },
  async getStudentsByRoom(room) {
    if (!sb) return [];
    const { data, error } = await sb.from("students").select("*").eq("room", room).order("number");
    if (error) throw error;
    return signPhotos(data);
  },
  // ค้นนักเรียนจากเลขประจำตัว (ไม่ดึงข้อมูลใบหน้า — เบา)
  async getStudentByCode(code) {
    if (!sb) return null;
    const { data, error } = await sb.rpc("find_student", { p_code: code });
    if (!error) return data[0] || null;
    if (error.code !== "PGRST202") throw error; // PGRST202 = ยังไม่ได้รัน migration-phase-h
    const old = await sb.from("students").select("id, student_code, prefix, first_name, last_name, room, number")
      .eq("student_code", code).maybeSingle();
    if (old.error) throw old.error;
    return old.data;
  },
  async getStudent(id) {
    if (!sb) return null;
    const { data, error } = await sb.from("students").select("*").eq("id", id).single();
    if (error) throw error;
    return data;
  },
  async createStudent(student) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { data, error } = await sb.from("students").insert(student).select().single();
    if (error) throw error;
    return data;
  },
  async updateStudent(id, updates) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { data, error } = await sb.from("students").update({ ...updates, updated_at: new Date().toISOString() }).eq("id", id).select().single();
    if (error) throw error;
    return data;
  },
  async deleteStudent(id) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { error } = await sb.from("students").delete().eq("id", id);
    if (error) throw error;
  },
  // เลื่อนชั้น: ย้ายนักเรียนทั้งห้องไปห้องใหม่ (ประวัติเก่าไม่กระทบ เพราะ snapshot ห้องไว้แล้ว)
  async promoteRoom(fromRoom, toRoom) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { data, error } = await sb.from("students")
      .update({ room: toRoom, updated_at: new Date().toISOString() })
      .eq("room", fromRoom).select();
    if (error) throw error;
    return data;
  },
  // ย้ายนักเรียนที่เลือก (รายคน) ไปห้องใหม่
  async setStudentsRoom(ids, toRoom) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    if (!ids || ids.length === 0) return [];
    const { data, error } = await sb.from("students")
      .update({ room: toRoom, updated_at: new Date().toISOString() })
      .in("id", ids).select();
    if (error) throw error;
    return data;
  },

  // ---------- Subjects ----------
  async getSubjects() {
    if (!sb) return [];
    const { data, error } = await sb.from("subjects").select("*").order("subject_code");
    if (error) throw error;
    return data;
  },
  async createSubject(subject) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { data, error } = await sb.from("subjects").insert(subject).select().single();
    if (error) throw error;
    return data;
  },
  async updateSubject(id, updates) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { data, error } = await sb.from("subjects").update(updates).eq("id", id).select().single();
    if (error) throw error;
    return data;
  },
  async deleteSubject(id) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { error } = await sb.from("subjects").delete().eq("id", id);
    if (error) throw error;
  },

  // ---------- Attendance ----------
  async getAttendance(filters = {}) {
    if (!sb) return [];
    const rows = await this._all(() => {
      let q = sb.from("attendance").select("*, students(id, student_code, prefix, first_name, last_name, room, number, photo_url), subjects(*)");
      if (filters.date) q = q.eq("check_date", filters.date);
      if (filters.year) q = q.eq("academic_year", filters.year);
      if (filters.subject_id) q = q.eq("subject_id", filters.subject_id);
      if (filters.student_id) q = q.eq("student_id", filters.student_id);
      return q.order("check_time", { ascending: false }).order("id");
    });
    await signPhotos(rows.map(r => r.students));
    return rows;
  },
  async markAttendance(record) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { data, error } = await sb.from("attendance").upsert(record, { onConflict: "student_id,subject_id,check_date" }).select("*, students(id, student_code, prefix, first_name, last_name, room, number, photo_url), subjects(*)").single();
    if (error) throw error;
    await signPhotos([data.students]);
    return data;
  },
  async deleteAttendance(id) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { error } = await sb.from("attendance").delete().eq("id", id);
    if (error) throw error;
  },

  // ---------- Exam Results ----------
  async saveExamResult(record) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { data, error } = await sb.from("exam_results").insert(record).select().single();
    if (error) throw error;
    return data;
  },
  // ส่งข้อสอบออนไลน์ (record.id กำหนดมาแล้ว) — ส่งซ้ำได้ ไม่เกิดแถวซ้ำ · เกิน 20 วิ ถือว่าไม่สำเร็จ
  async submitExamResult(record) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 20000);
    try {
      const { error } = await sb.from("exam_results").insert(record).abortSignal(ctrl.signal);
      if (error && error.code !== "23505") throw error; // 23505 = เคยส่งถึงแล้ว
    } finally { clearTimeout(t); }
  },
  // หาผลสอบเดิมของนักเรียนคนนี้ในวิชานี้ (ปีการศึกษาปัจจุบัน) — กันสแกนกระดาษคำตอบซ้ำ
  async findExamResult({ subject_code, room, student_number, student_name }) {
    if (!sb) return null;
    const { data, error } = await sb.from("exam_results")
      .select("id, score, total, submitted_at")
      .eq("subject_code", subject_code).eq("room", room)
      .eq("student_number", student_number).eq("student_name", student_name)
      .eq("academic_year", this.currentYear())
      .order("submitted_at", { ascending: false }).limit(1);
    if (error) throw error;
    return data[0] || null;
  },
  // รายการผลสอบ (ไม่มีคำตอบรายข้อ — โหลดเพิ่มตอนเปิดดูด้วย getExamResult)
  async getExamResults(filters = {}) {
    if (!sb) return [];
    return this._all(() => {
      let q = sb.from("exam_results").select("id, subject_code, subject_name, room, student_name, student_number, score, total, violations, time_used_seconds, exam_date, submitted_at, academic_year, auto_score, needs_grading, graded");
      if (Staff.ownerScope()) q = q.eq("owner_id", Staff.ownerScope()); // ครูเห็นเฉพาะผลสอบวิชาของตัวเอง
      if (filters.room) q = q.eq("room", filters.room);
      if (filters.date) q = q.eq("exam_date", filters.date);
      if (filters.year) q = q.eq("academic_year", filters.year);
      return q.order("submitted_at", { ascending: false }).order("id");
    });
  },
  async getExamResult(id) {
    if (!sb) return null;
    const { data, error } = await sb.from("exam_results").select("*").eq("id", id).single();
    if (error) throw error;
    return data;
  },

  // ---------- Exam Subjects (วิชาสอบที่อัปโหลดผ่านเว็บ) ----------
  // หน้าเข้าสอบ: รายการวิชาแบบเบา (ไม่มีตัวข้อสอบ) แล้วค่อยโหลดข้อสอบเฉพาะวิชาที่เลือก
  async getExamSubjectList() {
    if (!sb) return [];
    const { data, error } = await sb.from("exam_subjects")
      .select("id, code, name, duration_minutes, rooms, hide_score, question_count").order("code");
    if (error) throw error;
    return data;
  },
  async getExamSubject(id) {
    if (!sb) return null;
    const { data, error } = await sb.from("exam_subjects").select("*").eq("id", id).single();
    if (error) throw error;
    return data;
  },
  // สลับข้อ/สลับตัวเลือก — เก็บใน app_settings คีย์ exam_shuffle:<id วิชา> (ใช้ได้ทั้งวิชาฝังในโค้ดและที่อัปโหลด)
  async getExamShuffle(id) {
    if (!sb) return {};
    const { data, error } = await sb.from("app_settings").select("value").eq("key", "exam_shuffle:" + id);
    if (error) throw error;
    return data[0] ? JSON.parse(data[0].value) : {};
  },
  async getExamShuffles() {
    if (!sb) return {};
    const { data, error } = await sb.from("app_settings").select("key, value").like("key", "exam_shuffle:%");
    if (error) throw error;
    return Object.fromEntries(data.map(r => [r.key.slice("exam_shuffle:".length), JSON.parse(r.value)]));
  },
  async setExamShuffle(id, { q, c }) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { error } = await sb.from("app_settings")
      .upsert({ key: "exam_shuffle:" + id, value: JSON.stringify({ q: !!q, c: !!c }) }, { onConflict: "key" });
    if (error) throw error;
  },
  // เวลาเปิด-ปิดเข้าสอบ — คีย์ exam_window:<id วิชา> = { ห้อง: {open, close} }
  async getExamWindow(id) {
    if (!sb) return {};
    const { data, error } = await sb.from("app_settings").select("value").eq("key", "exam_window:" + id);
    if (error) throw error;
    return data[0] ? JSON.parse(data[0].value) : {};
  },
  async getExamWindows() {
    if (!sb) return {};
    const { data, error } = await sb.from("app_settings").select("key, value").like("key", "exam_window:%");
    if (error) throw error;
    return Object.fromEntries(data.map(r => [r.key.slice("exam_window:".length), JSON.parse(r.value)]));
  },
  async setExamWindow(id, windows) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { error } = await sb.from("app_settings")
      .upsert({ key: "exam_window:" + id, value: JSON.stringify(windows) }, { onConflict: "key" });
    if (error) throw error;
  },
  async getExamSubjects() {
    if (!sb) return [];
    let q = sb.from("exam_subjects").select("*");
    if (Staff.ownerScope()) q = q.eq("owner_id", Staff.ownerScope()); // ครูเห็นเฉพาะวิชาของตัวเอง
    const { data, error } = await q.order("code");
    if (error) throw error;
    return data;
  },
  async createExamSubject(subject) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { data, error } = await sb.from("exam_subjects").insert(subject).select().single();
    if (error) throw error;
    return data;
  },
  async updateExamSubject(id, updates) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { data, error } = await sb.from("exam_subjects")
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq("id", id).select().single();
    if (error) throw error;
    return data;
  },
  async deleteExamSubject(id) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { error } = await sb.from("exam_subjects").delete().eq("id", id);
    if (error) throw error;
  },
  async deleteExamResult(id) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { error } = await sb.from("exam_results").delete().eq("id", id);
    if (error) throw error;
  },
  // บันทึกผลการตรวจข้ออัตนัยของครู
  async updateExamResult(id, updates) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { data, error } = await sb.from("exam_results").update(updates).eq("id", id).select().single();
    if (error) throw error;
    return data;
  },

  // ---------- Storage ----------
  async uploadPhoto(file, path) {
    if (!sb) throw new Error("กรุณาตั้งค่า Supabase ก่อน");
    const { data, error } = await sb.storage.from(PHOTO_BUCKET).upload(path, file, { upsert: true });
    if (error) throw error;
    // เก็บเป็นที่อยู่ของรูป (เปิดตรงๆ ไม่ได้ ต้องขอลิงก์ชั่วคราวด้วย signPhotos)
    const { data: urlData } = sb.storage.from(PHOTO_BUCKET).getPublicUrl(path);
    return urlData.publicUrl;
  },

  // ---------- Stats ----------
  async getStats() {
    if (!sb) return { totalStudents: 0, totalSubjects: 0, todayAttendance: 0 };
    // ตัวเลขรวม ดูได้โดยไม่ต้องล็อกอิน (ฟังก์ชัน home_stats — migration-phase-h)
    const { data: st, error } = await sb.rpc("home_stats", { p_date: new Date().toISOString().split("T")[0] });
    if (!error) return { totalStudents: st.students, totalSubjects: st.subjects, todayAttendance: st.today };
    if (error.code !== "PGRST202") throw error;
    const [students, subjects, todayAtt] = await Promise.all([
      sb.from("students").select("id", { count: "exact", head: true }),
      sb.from("subjects").select("id", { count: "exact", head: true }),
      sb.from("attendance").select("id", { count: "exact", head: true }).eq("check_date", new Date().toISOString().split("T")[0]),
    ]);
    return {
      totalStudents: students.count || 0,
      totalSubjects: subjects.count || 0,
      todayAttendance: todayAtt.count || 0,
    };
  },

  async getRooms() {
    if (!sb) return [];
    const { data, error } = await sb.from("students").select("room").order("room");
    if (error) throw error;
    return [...new Set(data.map(d => d.room))];
  },

  // รายชื่อปีการศึกษาที่มีข้อมูล (จากตาราง attendance หรือ exam_results)
  async getYears(table) {
    if (!sb) return [];
    const data = await this._all(() => sb.from(table).select("academic_year").order("id"));
    return [...new Set((data || []).map(d => d.academic_year).filter(Boolean))].sort().reverse();
  }
};

// ---------- Face API Helper ----------
const FaceHelper = {
  modelsLoaded: false,

  async loadModels() {
    if (this.modelsLoaded) return;
    const url = window.FACE_API_MODEL_URL;
    await Promise.all([
      faceapi.nets.ssdMobilenetv1.loadFromUri(url),
      faceapi.nets.faceLandmark68Net.loadFromUri(url),
      faceapi.nets.faceRecognitionNet.loadFromUri(url),
    ]);
    this.modelsLoaded = true;
  },

  async detectFace(input) {
    const detection = await faceapi
      .detectSingleFace(input, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 }))
      .withFaceLandmarks()
      .withFaceDescriptor();
    return detection;
  },

  async detectAllFaces(input) {
    const detections = await faceapi
      .detectAllFaces(input, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 }))
      .withFaceLandmarks()
      .withFaceDescriptors();
    return detections;
  },

  createMatcher(students) {
    const labeled = students
      .filter(s => s.face_descriptors && s.face_descriptors.length > 0)
      .map(s => {
        const descriptors = s.face_descriptors.map(d => new Float32Array(d));
        return new faceapi.LabeledFaceDescriptors(s.id, descriptors);
      });
    if (labeled.length === 0) return null;
    return new faceapi.FaceMatcher(labeled, window.FACE_MATCH_THRESHOLD);
  },

  drawDetections(canvas, detections, matchResults, studentsMap) {
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    detections.forEach((det, i) => {
      const box = det.detection.box;
      const match = matchResults ? matchResults[i] : null;
      const matched = match && match.label !== "unknown";

      ctx.strokeStyle = matched ? "#4ade80" : "#ff6b8a";
      ctx.lineWidth = 3;
      ctx.strokeRect(box.x, box.y, box.width, box.height);

      if (matched && studentsMap) {
        const student = studentsMap[match.label];
        if (student) {
          const label = `${student.prefix}${student.first_name} ${student.last_name}`;
          const conf = ((1 - match.distance) * 100).toFixed(0) + "%";
          ctx.fillStyle = "rgba(74, 222, 128, 0.85)";
          const textW = ctx.measureText(label + " " + conf).width + 16;
          ctx.fillRect(box.x, box.y - 30, textW, 28);
          ctx.fillStyle = "#000";
          ctx.font = "bold 14px 'IBM Plex Sans Thai', sans-serif";
          ctx.fillText(label + " " + conf, box.x + 8, box.y - 10);
        }
      } else if (!matched) {
        ctx.fillStyle = "rgba(255, 107, 138, 0.85)";
        ctx.fillRect(box.x, box.y - 30, 100, 28);
        ctx.fillStyle = "#fff";
        ctx.font = "bold 14px 'IBM Plex Sans Thai', sans-serif";
        ctx.fillText("ไม่รู้จัก", box.x + 8, box.y - 10);
      }
    });
  },

  canvasToBlob(canvas) {
    return new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.85));
  }
};
