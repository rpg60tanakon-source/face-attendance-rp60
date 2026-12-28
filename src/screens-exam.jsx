/* ===== Mode 5: Midterm Exam (สอบระหว่างภาค) ===== */
function ScreenExam({ showToast }) {
  // stage: subject -> room -> info -> exam -> result
  const [stage, setStage] = React.useState("subject");
  const [subject, setSubject] = React.useState(null);  // วิชาที่เลือก
  const [room, setRoom] = React.useState("");       // ห้องที่เลือก (ยืนยันรหัสแล้ว)
  const [pickRoom, setPickRoom] = React.useState(""); // ห้องที่กำลังจะกรอกรหัส
  const [password, setPassword] = React.useState("");
  const [name, setName] = React.useState("");
  const [number, setNumber] = React.useState("");
  const [answers, setAnswers] = React.useState({});
  const [timeLeft, setTimeLeft] = React.useState(0);
  const [result, setResult] = React.useState(null);
  const [violations, setViolations] = React.useState(0);
  const [saving, setSaving] = React.useState(false);
  const [fsLost, setFsLost] = React.useState(false); // ออกจากเต็มจอ = ปิดข้อสอบชั่วคราว

  const [subjects, setSubjects] = React.useState(window.EXAM_SUBJECTS_BUILTIN || []);
  const [loadingSubjects, setLoadingSubjects] = React.useState(true);

  // รวมวิชาที่ฝังในโค้ด + วิชาที่อัปโหลดผ่านเว็บ
  React.useEffect(() => {
    (async () => {
      const builtIn = window.EXAM_SUBJECTS_BUILTIN || [];
      DB.loadCurrentYear();
      try {
        const rows = await DB.getExamSubjectList();
        const fromDb = rows.map(r => ({
          id: r.id, code: r.code, name: r.name,
          durationMinutes: r.duration_minutes,
          rooms: r.rooms || {}, hideScore: !!r.hide_score,
          questionCount: r.question_count || 0,
          questions: null, // โหลดตอนเลือกวิชา
        }));
        setSubjects([...builtIn, ...fromDb]);
      } catch (e) {
        console.error("โหลดวิชาจากฐานข้อมูลไม่สำเร็จ:", e);
        setSubjects(builtIn);
      }
      setLoadingSubjects(false);
    })();
  }, []);

  const questions = (subject && subject.questions) || [];
  const [openingSubject, setOpeningSubject] = React.useState(false);

  // เลือกวิชา — วิชาจากฐานข้อมูลโหลดตัวข้อสอบตอนนี้ (ไม่โหลดทุกวิชาตั้งแต่แรก)
  const chooseSubject = async (s) => {
    setOpeningSubject(true);
    try {
      // อ่านการตั้งค่าสลับข้อล่าสุดเสมอ — โหลดไม่ได้ให้กดใหม่ ไม่ปล่อยให้สอบแบบไม่สลับโดยครูไม่รู้
      const shuffle = await DB.getExamShuffle(s.id);
      const windows = await loadExamWindow(s.id);
      const qs = s.questions || (await DB.getExamSubject(s.id)).questions || [];
      setSubject({ ...s, questions: qs, shuffle, windows });
      setStage("room");
    } catch (e) {
      showToast("โหลดข้อสอบไม่สำเร็จ: " + (e.message || ""), "error");
    }
    setOpeningSubject(false);
  };
  // เวลาเปิด-ปิดเข้าสอบของแต่ละห้อง (มีผลเฉพาะก่อนกดเริ่มสอบ)
  const windowOf = useExamWindow(subject && subject.id, subject && subject.windows, stage === "room" || stage === "info");
  const canEnter = (r) => {
    const { win, status } = windowOf(r);
    if (status === "before") showToast(`ห้อง ${r} เปิดสอบ ${examFmtDay(win.open)} ${examFmtTime(win.open)} น.`, "error");
    if (status === "closed") showToast(`ห้อง ${r} หมดเวลาเข้าสอบแล้ว`, "error");
    return status === "none" || status === "open";
  };
  // ห้องและรหัสผ่านมาจากวิชาที่เลือก (แต่ละวิชามีห้องของตัวเอง)
  const roomPasswords = subject ? (subject.rooms || {}) : {};
  const rooms = Object.keys(roomPasswords);
  const durationSec = (subject ? subject.durationMinutes || 60 : 60) * 60;

  const timerRef = React.useRef(null);
  const startTimeRef = React.useRef(null);
  const submittedRef = React.useRef(false);
  const violationsRef = React.useRef(0);
  const answersRef = React.useRef({});
  const draftRef = React.useRef(null); // ข้อมูลชุดที่กำลังสอบ (id, วิชา, ห้อง, ชื่อ, เวลาเริ่ม) สำหรับสำรองลงเครื่อง
  const queue = useExamQueue();
  React.useEffect(() => () => { ExamQueue.viewingId = null; ExamQueue._notify(); }, []);

  // สำรองคำตอบลงเครื่อง — เรียกทุกครั้งที่ตอบ/มีการบันทึกการออกจากหน้า
  const backupDraft = () => {
    if (!draftRef.current || submittedRef.current) return;
    ExamDraft.save({ ...draftRef.current, answers: answersRef.current, violations: violationsRef.current });
  };
  const suppressViolationRef = React.useRef(false); // ระงับการนับตอนเปิดกล่องยืนยันของระบบเอง

  // เปิดกล่อง confirm ของระบบโดยไม่ให้ถูกนับเป็นการทุจริต
  // (กล่อง confirm ทำให้หน้าต่างเสียโฟกัสชั่วขณะ)
  const confirmSafe = (message) => {
    suppressViolationRef.current = true;
    const ok = window.confirm(message);
    // เคลียร์หลัง event blur/focus จากกล่องประมวลผลเสร็จ
    setTimeout(() => { suppressViolationRef.current = false; }, 800);
    return ok;
  };

  // เลือกคำตอบ — อัปเดต ref พร้อม state ทันที (ไม่รอ re-render)
  // เพื่อให้การส่งข้อสอบอ่านคำตอบล่าสุดเสมอ แม้กดส่งทันทีหลังเลือกข้อสุดท้าย
  const selectAnswer = (index, opt) => {
    const next = { ...answersRef.current, [index]: opt };
    answersRef.current = next;
    setAnswers(next);
    backupDraft();
  };

  // ---------- ป้องกันการทุจริต (เรียกตอนเข้าโหมดสอบ) ----------
  const beforeUnloadHandler = (e) => {
    e.preventDefault();
    e.returnValue = "กำลังทำข้อสอบอยู่ ต้องการออกจากหน้านี้จริงหรือไม่? การออกจะถือว่าส่งข้อสอบ";
    return e.returnValue;
  };
  const contextMenuHandler = (e) => { e.preventDefault(); return false; };

  const addViolation = (msg) => {
    if (submittedRef.current || suppressViolationRef.current) return;
    violationsRef.current += 1;
    setViolations(violationsRef.current);
    backupDraft();
    showToast(`⚠️ ${msg} (ครั้งที่ ${violationsRef.current}) — บันทึกให้ครูแล้ว`, "error");
  };

  const visibilityHandler = () => {
    if (document.hidden && !suppressViolationRef.current) {
      addViolation("ตรวจพบการออกจากหน้าสอบ");
      setFsLost(true);
    }
  };

  // เสียโฟกัส (คลิกไปหน้าต่างอื่น / ย่อหน้าต่าง / Alt+Tab) → ซ่อนข้อสอบทันที
  // ทำงานได้ทุกเบราว์เซอร์ แม้เข้าโหมดเต็มจอไม่ได้
  const blurHandler = () => {
    if (submittedRef.current || suppressViolationRef.current) return;
    addViolation("ออกจากหน้าต่างสอบ");
    setFsLost(true);
  };

  // ห้ามคัดลอก / ตัด / ลากเลือกข้อความ
  const copyHandler = (e) => {
    e.preventDefault();
    if (!submittedRef.current) showToast("🚫 ห้ามคัดลอกข้อความระหว่างสอบ", "error");
    return false;
  };
  const selectStartHandler = (e) => { e.preventDefault(); return false; };

  // บล็อกคีย์ลัด: Ctrl+C/X/A/S/P/U, F12, Ctrl+Shift+I/J/C
  const keyDownHandler = (e) => {
    const k = (e.key || "").toLowerCase();
    const ctrl = e.ctrlKey || e.metaKey;
    if (e.key === "F12") { e.preventDefault(); return false; }
    if (ctrl && e.shiftKey && ["i", "j", "c"].includes(k)) { e.preventDefault(); return false; }
    if (ctrl && ["c", "x", "a", "s", "p", "u"].includes(k)) {
      e.preventDefault();
      if (k === "c" || k === "x") {
        if (!submittedRef.current) showToast("🚫 ห้ามคัดลอกข้อความระหว่างสอบ", "error");
      }
      return false;
    }
  };

  // บังคับเต็มจอ — ถ้าออกจากเต็มจอ ข้อสอบจะถูกปิดทันที
  const fsEnabledRef = React.useRef(false);
  const fullscreenHandler = () => {
    if (!fsEnabledRef.current || submittedRef.current) return;
    if (!document.fullscreenElement) {
      addViolation("ออกจากโหมดเต็มจอ");
      setFsLost(true);
    } else {
      setFsLost(false);
    }
  };

  const requestFullscreen = () => {
    const el = document.documentElement;
    const fn = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
    if (!fn) return Promise.reject(new Error("no fullscreen"));
    return fn.call(el);
  };

  const enableAntiCheat = () => {
    window.addEventListener("beforeunload", beforeUnloadHandler);
    document.addEventListener("contextmenu", contextMenuHandler);
    document.addEventListener("visibilitychange", visibilityHandler);
    document.addEventListener("copy", copyHandler);
    document.addEventListener("cut", copyHandler);
    document.addEventListener("selectstart", selectStartHandler);
    document.addEventListener("dragstart", selectStartHandler);
    document.addEventListener("keydown", keyDownHandler, true);
    document.addEventListener("fullscreenchange", fullscreenHandler);
    window.addEventListener("blur", blurHandler);
    // เข้าโหมดเต็มจอ (ต้องเรียกจากการคลิกของผู้ใช้ = ปุ่มเริ่มสอบ)
    requestFullscreen()
      .then(() => { fsEnabledRef.current = true; })
      .catch(() => { fsEnabledRef.current = false; }); // เบราว์เซอร์ไม่รองรับ → ไม่บังคับ
  };

  const disableAntiCheat = () => {
    window.removeEventListener("beforeunload", beforeUnloadHandler);
    document.removeEventListener("contextmenu", contextMenuHandler);
    document.removeEventListener("visibilitychange", visibilityHandler);
    document.removeEventListener("copy", copyHandler);
    document.removeEventListener("cut", copyHandler);
    document.removeEventListener("selectstart", selectStartHandler);
    document.removeEventListener("dragstart", selectStartHandler);
    document.removeEventListener("keydown", keyDownHandler, true);
    document.removeEventListener("fullscreenchange", fullscreenHandler);
    window.removeEventListener("blur", blurHandler);
    fsEnabledRef.current = false;
    try {
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    } catch (e) {}
  };

  // cleanup เมื่อออกจากหน้า
  React.useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      disableAntiCheat();
    };
  }, []);

  // ---------- ตัวจับเวลา ----------
  const submitRef = React.useRef(null); // ตัวล่าสุดเสมอ (ตัวจับเวลาไม่ค้างข้อมูลเก่า)
  const startTimer = (startedAt, durationSec) => {
    startTimeRef.current = startedAt;
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startTimeRef.current) / 1000);
      const remain = durationSec - elapsed;
      if (remain <= 0) {
        setTimeLeft(0);
        clearInterval(timerRef.current);
        submitRef.current(true); // หมดเวลา = ส่งอัตโนมัติ
      } else {
        setTimeLeft(remain);
      }
    }, 1000);
  };

  // ---------- Flow: เลือกห้อง + รหัสผ่าน ----------
  const verifyPassword = () => {
    if (!canEnter(pickRoom)) return;
    const correct = roomPasswords[pickRoom];
    if (password === correct) {
      setRoom(pickRoom);
      setStage("info");
      showToast(`เข้าห้อง ${pickRoom} สำเร็จ`, "success");
    } else {
      showToast("รหัสผ่านห้องไม่ถูกต้อง", "error");
    }
  };

  // ---------- Flow: เริ่มสอบ ----------
  const startExam = () => {
    if (!name.trim()) { showToast("กรุณากรอกชื่อ-นามสกุล", "error"); return; }
    if (!number.trim()) { showToast("กรุณากรอกเลขที่หรือรหัสสอบ", "error"); return; }
    if (!canEnter(room)) return;
    setStage("exam");
    submittedRef.current = false;
    violationsRef.current = 0;
    answersRef.current = {};
    setAnswers({});
    setViolations(0);
    setFsLost(false);
    setTimeLeft(durationSec);
    const startedAt = Date.now();
    draftRef.current = {
      id: examUuid(), subjectId: subject.id, code: subject.code, subjectName: subject.name,
      room, name: name.trim(), number, startedAt, durationSec,
      order: makeExamOrder(questions, subject.shuffle), // เก็บไว้ในชุดสำรอง → กลับมาทำต่อได้ลำดับเดิม
    };
    backupDraft();
    enableAntiCheat();
    startTimer(startedAt, durationSec);
  };

  // ---------- Flow: กลับมาทำข้อสอบที่ค้าง (เครื่องดับ/รีเฟรช) ----------
  const [drafts] = React.useState(() => ExamDraft.list().filter(d => !ExamQueue.has(d.id)));
  const [resume, setResume] = React.useState(null);        // { draft, subject }
  const [resumeNo, setResumeNo] = React.useState("");
  const openResume = async (d) => {
    setOpeningSubject(true);
    try {
      let s = (window.EXAM_SUBJECTS_BUILTIN || []).find(x => x.id === d.subjectId);
      if (!s) {
        const r = await DB.getExamSubject(d.subjectId);
        s = { id: r.id, code: r.code, name: r.name, durationMinutes: r.duration_minutes,
          rooms: r.rooms || {}, hideScore: !!r.hide_score, questions: r.questions || [] };
      }
      setResume({ draft: d, subject: s });
      setResumeNo(""); setPassword("");
      setStage("resume");
    } catch (e) {
      showToast("โหลดข้อสอบไม่สำเร็จ ลองใหม่อีกครั้ง: " + (e.message || ""), "error");
    }
    setOpeningSubject(false);
  };
  const confirmResume = () => {
    const { draft: d, subject: s } = resume;
    // เครื่องอาจใช้ร่วมกันหลายคน — ต้องรู้ทั้งรหัสห้องและเลขที่ของเจ้าของข้อสอบ
    if (normExamNo(resumeNo) !== normExamNo(d.number) || password !== (s.rooms || {})[d.room]) {
      showToast("เลขที่/รหัสสอบ หรือรหัสผ่านห้องไม่ถูกต้อง", "error"); return;
    }
    // ใช้เวลาเดิม ไม่ได้เวลาเพิ่ม · รีเฟรช/ปิดแท็บถูกนับเป็นการออกไปแล้วตอน visibilitychange ส่วนไฟดับไม่นับ
    const remain = d.durationSec - Math.floor((Date.now() - d.startedAt) / 1000);
    setSubject(s); setRoom(d.room); setName(d.name); setNumber(d.number);
    submittedRef.current = false;
    violationsRef.current = d.violations || 0;
    answersRef.current = d.answers || {};
    draftRef.current = d;
    setAnswers(answersRef.current);
    setViolations(violationsRef.current);
    setFsLost(false);
    setTimeLeft(Math.max(0, remain));
    setStage("exam");
    backupDraft();
    if (remain > 0) enableAntiCheat();
    startTimer(d.startedAt, d.durationSec); // หมดเวลาแล้ว → ส่งคำตอบที่สำรองไว้ทันที
  };

  // ---------- ส่งข้อสอบ ----------
  const handleSubmit = async (auto = false) => {
    if (submittedRef.current) return;
    if (!auto) {
      const unanswered = questions.length - Object.keys(answersRef.current).length;
      const msg = unanswered > 0
        ? `ยังไม่ได้ตอบ ${unanswered} ข้อ ต้องการส่งข้อสอบเลยหรือไม่?`
        : "ต้องการส่งข้อสอบหรือไม่?";
      if (!confirmSafe(msg)) return;
    }
    submittedRef.current = true;
    if (timerRef.current) clearInterval(timerRef.current);
    disableAntiCheat();

    const ans = answersRef.current;
    // ตรวจปรนัยอัตโนมัติ (1 คะแนน/ข้อ) · อัตนัยรอครูตรวจ
    let autoScore = 0, maxScore = 0, hasSubjective = false;
    questions.forEach((q, i) => {
      if (q.type === "text") { maxScore += (q.points || 1); hasSubjective = true; }
      else { maxScore += 1; if (ans[i] === q.answer) autoScore++; }
    });
    const timeUsed = startTimeRef.current
      ? Math.min(durationSec, Math.floor((Date.now() - startTimeRef.current) / 1000))
      : 0;

    const resultData = {
      id: draftRef.current.id,
      subject_code: subject.code, subject_name: subject.name,
      room, student_name: name.trim(), student_number: normExamNo(number),
      score: autoScore, total: maxScore,          // score = คะแนนปัจจุบัน (ปรนัย จนกว่าครูจะตรวจอัตนัย)
      auto_score: autoScore,
      needs_grading: hasSubjective,
      graded: !hasSubjective,                      // ถ้ามีอัตนัย = ยังไม่ถือว่าตรวจครบ
      answers: ans, violations: violationsRef.current,
      time_used_seconds: timeUsed,
      academic_year: DB.currentYear(),
    };

    // เก็บลงเครื่องก่อน แล้วค่อยส่ง — ส่งไม่ผ่าน ExamQueue จะส่งซ้ำเองจนสำเร็จ
    ExamQueue.viewingId = resultData.id;
    if (ExamQueue.add(resultData)) ExamDraft.remove(resultData.id);
    setSaving(true);
    const { ok, error } = await ExamQueue.send(resultData.id, { retry: false });
    if (!ok) showToast("ยังส่งข้อสอบไม่สำเร็จ ระบบจะส่งซ้ำให้อัตโนมัติ: " + error, "error");
    setSaving(false);

    setResult({ ...resultData, auto });
    setStage("result");
    window.scrollTo(0, 0);
  };

  submitRef.current = handleSubmit;

  const fmtTime = (sec) => {
    const m = Math.floor(sec / 60), s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  // ===================== RENDER =====================

  // ----- Stage: เลือกวิชา -----
  if (stage === "subject") {
    return (
      <div className="page-enter" style={{ maxWidth: 620, margin: "0 auto", padding: "40px 20px" }}>
        <PageHeader title="เข้าสอบ" subtitle="เลือกวิชาที่จะสอบ" />
        {drafts.length > 0 && (
          <Card style={{ marginBottom: 16, border: "2px solid var(--primary)" }}>
            <h3 style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 600 }}>📌 มีข้อสอบที่ทำค้างไว้ในเครื่องนี้</h3>
            <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--text-dim)" }}>
              ถ้าเป็นของคุณ กดเพื่อทำต่อ คำตอบเดิมยังอยู่ (เวลาเดินต่อจากเดิม) · ถ้าไม่ใช่ เลือกวิชาด้านล่างได้ตามปกติ
            </p>
            {drafts.map(d => {
              const over = Date.now() - d.startedAt >= d.durationSec * 1000;
              return (
                <button key={d.id} className="btn btn-ghost" disabled={openingSubject} onClick={() => openResume(d)}
                  style={{ width: "100%", height: "auto", padding: "12px 14px", marginBottom: 8, justifyContent: "space-between", textAlign: "left" }}>
                  <span>
                    <strong>{d.name}</strong> · ห้อง {d.room}<br />
                    <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{d.code} {d.subjectName} · ตอบแล้ว {Object.keys(d.answers || {}).length} ข้อ</span>
                  </span>
                  <span style={{ color: "var(--primary)", fontWeight: 600 }}>{over ? "หมดเวลา — ส่งคำตอบ" : "ทำต่อ"} →</span>
                </button>
              );
            })}
          </Card>
        )}
        <Card>
          <h3 style={{ margin: "0 0 16px", fontSize: 16, fontWeight: 600 }}>เลือกรายวิชา</h3>
          {loadingSubjects ? (
            <p style={{ color: "var(--text-dim)", fontSize: 14 }}>กำลังโหลดรายวิชา...</p>
          ) : subjects.length === 0 ? (
            <p style={{ color: "var(--text-dim)", fontSize: 14 }}>ยังไม่มีชุดข้อสอบในระบบ</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {subjects.map(s => (
                <button key={s.id} className="btn btn-ghost" disabled={openingSubject}
                  style={{ height: "auto", padding: "16px 18px", justifyContent: "flex-start", textAlign: "left" }}
                  onClick={() => chooseSubject(s)}>
                  <span style={{ fontSize: 28, marginRight: 12 }}>📚</span>
                  <span style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <span style={{ fontWeight: 600, fontSize: 15 }}>{s.name}</span>
                    <span style={{ fontSize: 12, color: "var(--text-dim)" }}>
                      {s.code} · {s.questions ? s.questions.length : s.questionCount} ข้อ · {s.durationMinutes || 60} นาที
                    </span>
                    <span style={{ fontSize: 12, color: "var(--accent)" }}>
                      🏫 {Object.keys(s.rooms || {}).join(", ") || "ยังไม่กำหนดห้อง"}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </Card>
      </div>
    );
  }

  // ----- Stage: ยืนยันตัวก่อนทำข้อสอบที่ค้างต่อ -----
  if (stage === "resume" && resume) {
    const d = resume.draft;
    const over = Date.now() - d.startedAt >= d.durationSec * 1000;
    return (
      <div className="page-enter" style={{ maxWidth: 560, margin: "0 auto", padding: "40px 20px" }}>
        <PageHeader title="เข้าสอบ" subtitle={`${d.code} - ${d.subjectName} · ห้อง ${d.room}`} />
        <Card>
          <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>ทำข้อสอบต่อ: {d.name}</h3>
          <div className="field" style={{ marginBottom: 14 }}>
            <label>เลขที่ / รหัสสอบ ที่กรอกไว้ตอนเริ่มสอบ</label>
            <input className="input" inputMode="numeric" value={resumeNo} autoFocus onChange={e => setResumeNo(e.target.value)} />
          </div>
          <div className="field" style={{ marginBottom: 20 }}>
            <label>รหัสผ่านห้อง {d.room}</label>
            <input className="input" type="password" value={password} onChange={e => setPassword(e.target.value)}
              onKeyDown={e => e.key === "Enter" && confirmResume()} />
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
            <button className="btn btn-ghost" onClick={() => { setResume(null); setPassword(""); setStage("subject"); }}>← กลับ</button>
            <button className="btn btn-primary" onClick={confirmResume}>{over ? "ส่งคำตอบที่ทำไว้" : "▶ ทำข้อสอบต่อ"}</button>
          </div>
        </Card>
      </div>
    );
  }

  // ----- Stage: เลือกห้อง + รหัสผ่าน -----
  if (stage === "room") {
    return (
      <div className="page-enter" style={{ maxWidth: 620, margin: "0 auto", padding: "40px 20px" }}>
        <PageHeader title="เข้าสอบ" subtitle={subject ? `${subject.code} - ${subject.name}` : ""} />
        <Card>
          {!pickRoom ? (
            <>
              <h3 style={{ margin: "0 0 16px", fontSize: 16, fontWeight: 600 }}>เลือกห้องสอบ</h3>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 16 }}>
                {rooms.map(r => {
                  const info = windowOf(r);
                  return (
                    <button key={r} className="btn btn-ghost"
                      style={{ minHeight: 72, height: "auto", padding: "12px 10px", fontSize: 18, fontWeight: 600, flexDirection: "column", gap: 4, whiteSpace: "normal" }}
                      onClick={() => { if (canEnter(r)) { setPickRoom(r); setPassword(""); } }}>
                      <span>🏫 {r}</span>
                      <ExamWindowNote info={info} style={{ fontSize: 12 }} />
                    </button>
                  );
                })}
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => { setSubject(null); setStage("subject"); }}>
                ← เปลี่ยนวิชา
              </button>
            </>
          ) : (
            <>
              <h3 style={{ margin: "0 0 6px", fontSize: 16, fontWeight: 600 }}>
                ห้อง {pickRoom} — กรอกรหัสผ่าน
              </h3>
              <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--text-dim)" }}>
                รหัสผ่านจากครูผู้คุมสอบ
              </p>
              <div className="field" style={{ marginBottom: 20 }}>
                <label>รหัสผ่านห้อง {pickRoom}</label>
                <input className="input" type="password" placeholder="••••••" value={password} autoFocus
                  onChange={e => setPassword(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && verifyPassword()} />
              </div>
              <div style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
                <button className="btn btn-ghost" onClick={() => { setPickRoom(""); setPassword(""); }}>
                  ← เปลี่ยนห้อง
                </button>
                <button className="btn btn-primary" onClick={verifyPassword}>ยืนยันรหัสผ่าน</button>
              </div>
            </>
          )}
        </Card>
      </div>
    );
  }

  // ----- Stage: กรอกชื่อ-เลขที่ -----
  if (stage === "info") {
    return (
      <div className="page-enter" style={{ maxWidth: 560, margin: "0 auto", padding: "40px 20px" }}>
        <PageHeader title="ข้อมูลผู้เข้าสอบ" subtitle={`${subject.code} - ${subject.name} · ห้อง ${room}`} />
        <Card>
          <div style={{
            padding: "10px 14px", borderRadius: 10, marginBottom: 20,
            background: "var(--warn-soft)", border: "1px solid rgba(250,204,21,0.3)",
            fontSize: 13, color: "var(--text-dim)", lineHeight: 1.7,
          }}>
            <strong style={{ color: "var(--warn)" }}>⚠️ กติกาการสอบ</strong><br />
            • มีเวลา <strong>{subject.durationMinutes || 60} นาที</strong> ({questions.length} ข้อ)<br />
            • ข้อสอบจะเปิด <strong>โหมดเต็มจอ</strong> — ถ้าออกจากเต็มจอ ข้อสอบจะถูกซ่อนทันที (เวลายังเดิน)<br />
            • ห้ามคัดลอกข้อความ (Ctrl+C) ห้ามคลิกขวา<br />
            • ห้ามสลับ/ย่อ/ปิดแท็บ — ระบบบันทึกทุกครั้งที่ออกจากหน้าสอบ<br />
            • เมื่อหมดเวลา ระบบจะส่งข้อสอบอัตโนมัติ
          </div>
          <div className="field" style={{ marginBottom: 14 }}>
            <label>ชื่อ - นามสกุล</label>
            <input className="input" placeholder="เช่น เด็กชายสมชาย ใจดี" value={name} autoFocus
              onChange={e => setName(e.target.value)} />
          </div>
          <div className="field" style={{ marginBottom: 24 }}>
            <label>เลขที่ / รหัสสอบ</label>
            <input className="input" inputMode="numeric" placeholder="เลขที่ในห้อง หรือรหัสสอบ เช่น 01001" value={number}
              onChange={e => setNumber(e.target.value.replace(/[^\dA-Za-z-]/g, ""))} />
          </div>
          <ExamWindowNote info={windowOf(room)} style={{ marginBottom: 12, textAlign: "center" }} />
          <button className="btn btn-primary" style={{ width: "100%", height: 52, fontSize: 16 }}
            onClick={startExam}>
            ▶ เริ่มสอบ
          </button>
        </Card>
      </div>
    );
  }

  // ----- Stage: ทำข้อสอบ (เต็มจอ) -----
  if (stage === "exam") {
    const answeredCount = Object.keys(answers).length;
    const lowTime = timeLeft <= 60;
    const order = draftRef.current && draftRef.current.order;
    return (
      <div style={{
        position: "fixed", inset: 0, zIndex: 200,
        background: "var(--bg)", overflowY: "auto",
        userSelect: "none", WebkitUserSelect: "none", MozUserSelect: "none", msUserSelect: "none",
      }}
        onContextMenu={e => e.preventDefault()}
        onCopy={e => e.preventDefault()}
        onCut={e => e.preventDefault()}
      >
        {/* ออกจากเต็มจอ = ปิดข้อสอบทันที (กันย่อหน้าต่างไปถาม AI) */}
        {fsLost && (
          <div style={{
            position: "fixed", inset: 0, zIndex: 300,
            background: "rgba(243,245,250,0.98)", backdropFilter: "blur(18px)",
            display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
          }}>
            <Card style={{ maxWidth: 460, textAlign: "center", border: "2px solid var(--danger)" }}>
              <div style={{ fontSize: 64, marginBottom: 12 }}>🚫</div>
              <h2 style={{ margin: "0 0 8px", color: "var(--danger)" }}>ข้อสอบถูกซ่อนไว้</h2>
              <p style={{ color: "var(--text-dim)", fontSize: 14, lineHeight: 1.7, margin: "0 0 8px" }}>
                ตรวจพบการออกจากหน้าสอบ — ระบบซ่อนข้อสอบเพื่อป้องกันการทุจริต
                <br />กดปุ่มด้านล่างเพื่อกลับเข้าทำข้อสอบต่อ
              </p>
              <p style={{ color: "var(--warn)", fontSize: 13, margin: "0 0 20px" }}>
                ⏱ เวลายังเดินอยู่ · ⚠️ บันทึกการออกแล้ว {violations} ครั้ง
              </p>
              <button className="btn btn-primary" style={{ width: "100%", height: 50, fontSize: 16 }}
                onClick={() => { requestFullscreen().then(() => setFsLost(false)).catch(() => {}); }}>
                ⛶ กลับเข้าโหมดสอบ
              </button>
            </Card>
          </div>
        )}

        {/* Sticky exam bar */}
        <div style={{
          position: "sticky", top: 0, zIndex: 10,
          background: "rgba(255,255,255,0.96)", boxShadow: "0 2px 10px rgba(16,24,40,0.06)",
          borderBottom: "1px solid var(--border)", backdropFilter: "blur(10px)",
          padding: "12px 20px",
        }}>
          <div style={{ maxWidth: 820, margin: "0 auto", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>
              📝 {subject.code} · {room}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-dim)" }}>{name} เลขที่ {number}</div>
            <div className="grow" />
            {violations > 0 && (
              <span className="chip" style={{ color: "var(--danger)", background: "var(--danger-soft)", borderColor: "rgba(255,107,138,0.3)" }}>
                ⚠️ ออกจากหน้า {violations} ครั้ง
              </span>
            )}
            <span style={{ fontSize: 13, color: "var(--text-dim)" }}>
              ตอบแล้ว {answeredCount}/{questions.length}
            </span>
            <div className="mono" style={{
              fontSize: 20, fontWeight: 700, padding: "4px 14px", borderRadius: 10,
              background: lowTime ? "var(--danger-soft)" : "var(--primary-soft)",
              color: lowTime ? "var(--danger)" : "var(--primary)",
              animation: lowTime ? "pulse 1s ease infinite" : "none",
            }}>
              ⏱ {fmtTime(timeLeft)}
            </div>
          </div>
        </div>

        {/* Questions */}
        <div style={{ maxWidth: 820, margin: "0 auto", padding: "24px 20px 120px" }}>
          {/* i = เลขข้อเดิม (ใช้เก็บคำตอบ) · pos = ลำดับที่นักเรียนเห็น */}
          {examQuestionOrder(order, questions).map((i, pos) => { const q = questions[i]; return (
            <Card key={i} style={{ marginBottom: 16, borderLeft: answers[i] ? "3px solid var(--success)" : "3px solid var(--border)" }}>
              <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
                <div style={{
                  flexShrink: 0, width: 30, height: 30, borderRadius: 8,
                  background: "var(--primary-soft)", color: "var(--primary)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontWeight: 700, fontSize: 14,
                }}>{pos + 1}</div>
                <div style={{ fontWeight: 500, fontSize: 15, lineHeight: 1.5, paddingTop: 4 }}>
                  {q.type === "text" && (
                    <span className="chip" style={{ marginRight: 8, color: "var(--accent)", background: "var(--accent-soft)", borderColor: "rgba(245,158,11,0.3)" }}>
                      ✍️ อัตนัย · {q.points || 1} คะแนน
                    </span>
                  )}
                  {q.q}
                </div>
              </div>
              {q.type === "text" ? (
                <div style={{ paddingLeft: 40 }}>
                  <textarea className="textarea" style={{ minHeight: q.length === "long" ? 140 : 64 }}
                    placeholder="พิมพ์คำตอบที่นี่..."
                    value={answers[i] || ""}
                    onChange={e => selectAnswer(i, e.target.value)} />
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingLeft: 40 }}>
                  {((order && order.c[i]) || EXAM_LETTERS).map((opt, k) => {
                    const selected = answers[i] === opt;
                    return (
                      <button key={opt}
                        onClick={() => selectAnswer(i, opt)}
                        style={{
                          display: "flex", alignItems: "center", gap: 10, textAlign: "left",
                          padding: "10px 14px", borderRadius: 10, cursor: "pointer",
                          background: selected ? "var(--primary-soft)" : "var(--surface)",
                          border: `1px solid ${selected ? "var(--primary)" : "var(--border)"}`,
                          color: "var(--text)", fontSize: 14, transition: "all .15s",
                        }}>
                        <span style={{
                          flexShrink: 0, width: 24, height: 24, borderRadius: "50%",
                          border: `2px solid ${selected ? "var(--primary)" : "var(--border-strong)"}`,
                          background: selected ? "var(--primary)" : "transparent",
                          color: "#fff", display: "flex", alignItems: "center", justifyContent: "center",
                          fontSize: 12, fontWeight: 700,
                        }}>{EXAM_LETTERS[k]}</span>
                        <span>{q.options[opt]}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>
          ); })}

          <button className="btn btn-primary" style={{ width: "100%", height: 56, fontSize: 17, marginTop: 8 }}
            onClick={() => handleSubmit(false)} disabled={saving}>
            {saving ? "กำลังส่ง..." : "✅ ส่งข้อสอบ"}
          </button>
        </div>
      </div>
    );
  }

  // ----- Stage: ผลสอบ -----
  if (stage === "result" && result) {
    const pct = Math.round((result.score / result.total) * 100);
    const passed = pct >= 50;
    const pending = result.needs_grading;
    const hidden = !!(subject && subject.hideScore); // โหมดไม่แจ้งคะแนน
    const saved = queue.isSent(result.id);
    const expired = !saved && !queue.has(result.id); // เกิน 24 ชม. ลบออกจากเครื่องแล้ว
    const sending = queue.isSending(result.id);
    return (
      <div className="page-enter" style={{ maxWidth: 560, margin: "0 auto", padding: "40px 20px" }}>
        <Card style={{ textAlign: "center" }}>
          <div style={{ fontSize: 64, marginBottom: 8 }}>{!saved ? "📡" : hidden ? "✅" : pending ? "📝" : passed ? "🎉" : "📄"}</div>
          <h2 style={{ margin: "0 0 4px" }}>{saved ? "ส่งข้อสอบเรียบร้อย" : "ข้อสอบยังส่งไม่ถึงครู"}</h2>
          {expired && (
            <p style={{ color: "var(--danger)", fontSize: 14 }}>เกิน 24 ชั่วโมงแล้ว ระบบลบคำตอบออกจากเครื่องนี้ กรุณาแจ้งครูผู้คุมสอบ</p>
          )}
          {!saved && !expired && (
            <div style={{
              padding: "14px 16px", borderRadius: 12, margin: "12px 0 16px", fontSize: 14, lineHeight: 1.7,
              background: "var(--danger-soft)", border: "2px solid var(--danger)",
            }}>
              <strong style={{ color: "var(--danger)" }}>อย่าปิดหน้านี้ และแจ้งครูผู้คุมสอบ</strong><br />
              คำตอบเก็บไว้ในเครื่องนี้แล้ว ระบบจะส่งซ้ำให้เองเมื่ออินเทอร์เน็ตกลับมา (เก็บไว้ 24 ชั่วโมง)
              <button className="btn btn-primary" style={{ width: "100%", marginTop: 10 }} disabled={sending}
                onClick={() => queue.send(result.id)}>
                {sending ? "กำลังส่ง..." : "🔄 ส่งอีกครั้งตอนนี้"}
              </button>
            </div>
          )}
          <p style={{ color: "var(--text-dim)", margin: "0 0 4px", fontSize: 13 }}>
            {result.subject_code} - {result.subject_name}
          </p>
          <p style={{ color: "var(--text-dim)", margin: "0 0 20px", fontSize: 14 }}>
            {result.student_name} · ห้อง {result.room} เลขที่ {result.student_number}
            {result.auto && <span style={{ color: "var(--warn)" }}> (หมดเวลา)</span>}
          </p>

          {hidden ? saved && (
            <div style={{
              padding: "12px 16px", borderRadius: 12, marginBottom: 16,
              background: "var(--success-soft)", border: "1px solid rgba(74,222,128,0.3)",
              fontSize: 15, fontWeight: 600, color: "var(--success)",
            }}>
              ✓ ส่งคำตอบเรียบร้อยแล้ว — ครูจะแจ้งผลภายหลัง
            </div>
          ) : pending ? (
            <>
              <div style={{
                padding: "12px 16px", borderRadius: 12, marginBottom: 16,
                background: "var(--accent-soft)", border: "1px solid rgba(245,158,11,0.3)",
              }}>
                <div style={{ fontSize: 15, fontWeight: 600, color: "var(--accent)", marginBottom: 4 }}>
                  ⏳ รอครูตรวจข้ออัตนัย
                </div>
                <div style={{ fontSize: 13, color: "var(--text-dim)" }}>
                  คะแนนปรนัยเบื้องต้น <strong style={{ color: "var(--text)" }}>{result.auto_score}</strong> คะแนน ·
                  คะแนนเต็มทั้งหมด {result.total} คะแนน
                </div>
              </div>
            </>
          ) : (
            <>
              <div style={{
                fontSize: 52, fontWeight: 800,
                color: passed ? "var(--success)" : "var(--danger)",
              }}>
                {result.score}<span style={{ fontSize: 24, color: "var(--text-dim)" }}> / {result.total}</span>
              </div>
              <div style={{ fontSize: 18, color: "var(--text-dim)", marginBottom: 20 }}>{pct}%</div>
            </>
          )}

          {result.violations > 0 && (
            <div style={{
              padding: "8px 14px", borderRadius: 10, marginBottom: 16,
              background: "var(--danger-soft)", color: "var(--danger)", fontSize: 13,
            }}>
              ⚠️ ตรวจพบการออกจากหน้าสอบ {result.violations} ครั้ง (บันทึกให้ครูแล้ว)
            </div>
          )}

          <div style={{ fontSize: 13, color: "var(--text-mute)" }}>
            ใช้เวลา {fmtTime(result.time_used_seconds)} นาที · {saved
              ? "ผลถูกบันทึกเรียบร้อย"
              : "⚠️ ยังไม่ได้บันทึกผล"}
          </div>
        </Card>
      </div>
    );
  }

  return null;
}
