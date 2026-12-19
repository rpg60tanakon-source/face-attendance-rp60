/* ===== Attendance Reports ===== */
function ScreenReports({ showToast }) {
  const [subjects, setSubjects] = React.useState([]);
  const [attendance, setAttendance] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [filterDate, setFilterDate] = React.useState(new Date().toISOString().split("T")[0]);
  const [filterSubject, setFilterSubject] = React.useState("");
  const [filterRoom, setFilterRoom] = React.useState("");
  const [filterLocation, setFilterLocation] = React.useState("");
  const [filterYear, setFilterYear] = React.useState(DB.currentYear());
  const [years, setYears] = React.useState([]);
  const [sortBy, setSortBy] = React.useState("time-desc");

  // ห้องของแต่ละแถวใช้ snapshot ก่อน (ไม่เพี้ยนแม้เลื่อนชั้น) แล้วค่อย fallback ข้อมูลปัจจุบัน
  const rowRoom = (a) => a.room || a.students?.room || "ไม่ระบุ";
  const rowLocation = (a) => a.location || "ไม่ระบุ";

  React.useEffect(() => {
    (async () => {
      try {
        await DB.loadCurrentYear();
        const [subs, yrs] = await Promise.all([DB.getSubjects(), DB.getYears("attendance")]);
        setSubjects(subs);
        const yearList = yrs.length ? yrs : [DB.currentYear()];
        setYears(yearList);
        setFilterYear(yearList.includes(DB.currentYear()) ? DB.currentYear() : yearList[0]);
      } catch (e) { console.error(e); }
      setLoading(false);
    })();
  }, []);

  const loadAttendance = async () => {
    setLoading(true);
    try {
      const filters = {};
      if (filterDate) filters.date = filterDate;
      if (filterSubject) filters.subject_id = filterSubject;
      if (filterYear) filters.year = filterYear;
      const data = await DB.getAttendance(filters);
      setAttendance(data);
    } catch (e) { showToast("โหลดข้อมูลไม่สำเร็จ", "error"); }
    setLoading(false);
  };

  React.useEffect(() => { if (!loading) loadAttendance(); }, [filterDate, filterSubject, filterYear]);

  // ห้องให้เลือกกรอง มาจากข้อมูลที่โหลด (ห้อง snapshot)
  const rooms = React.useMemo(
    () => [...new Set(attendance.map(rowRoom))].filter(r => r !== "ไม่ระบุ")
      .sort((a, b) => a.localeCompare(b, "th", { numeric: true })),
    [attendance]
  );

  const filtered = attendance.filter(a => {
    if (filterRoom && rowRoom(a) !== filterRoom) return false;
    if (filterLocation && rowLocation(a) !== filterLocation) return false;
    return true;
  });

  const stats = React.useMemo(() => {
    const byRoom = {};
    filtered.forEach(a => {
      const room = rowRoom(a);
      if (!byRoom[room]) byRoom[room] = 0;
      byRoom[room]++;
    });
    return { total: filtered.length, byRoom };
  }, [filtered]);

  // เรียงลำดับข้อมูลตามที่เลือก
  const sorted = React.useMemo(() => {
    const arr = [...filtered];
    if (sortBy === "number") {
      // เรียงตามห้อง แล้วตามเลขที่ (น้อย→มาก) ในแต่ละห้อง
      // ปรับห้องให้เทียบกันโดยไม่สนใจจุด/ช่องว่าง (กันกรณีพิมพ์ "ม.4/2" กับ "ม4/2")
      const normRoom = s => (s || "").replace(/[\s.]/g, "");
      arr.sort((a, b) => {
        const ra = normRoom(rowRoom(a));
        const rb = normRoom(rowRoom(b));
        if (ra !== rb) return ra.localeCompare(rb, "th", { numeric: true });
        return (a.students?.number || 0) - (b.students?.number || 0);
      });
    } else if (sortBy === "time-asc") {
      arr.sort((a, b) => (a.check_time || "").localeCompare(b.check_time || ""));
    } else {
      // time-desc (ค่าเริ่มต้น): ล่าสุดก่อน
      arr.sort((a, b) => (b.check_time || "").localeCompare(a.check_time || ""));
    }
    return arr;
  }, [filtered, sortBy]);

  // ---- รายชื่อคนที่ไม่มาเรียน: นักเรียนในห้องที่ยังไม่มีบันทึกเช็คชื่อ (วันที่ + วิชาที่เลือก) ----
  const [absentOpen, setAbsentOpen] = React.useState(false);
  const [randomOpen, setRandomOpen] = React.useState(false);
  const [absentLoading, setAbsentLoading] = React.useState(false);
  const [allStudents, setAllStudents] = React.useState(null);
  const normRoomKey = s => (s || "").replace(/[\s.]/g, "");
  const openAbsent = async () => {
    if (!filterDate) { showToast("กรุณาเลือกวันที่ก่อน", "error"); return; }
    setAbsentOpen(true);
    if (allStudents) return;
    setAbsentLoading(true);
    try { setAllStudents(await DB.getStudentsLight()); }
    catch (e) { showToast("โหลดรายชื่อนักเรียนไม่สำเร็จ", "error"); }
    setAbsentLoading(false);
  };
  const absentGroups = React.useMemo(() => {
    if (!allStudents) return [];
    // ห้องที่ตรวจ: ห้องที่เลือก หรือทุกห้องที่มีคนเช็คชื่อในวัน/วิชานี้
    const targetRooms = filterRoom ? [filterRoom] : rooms;
    const present = new Set(attendance.map(a => a.student_id || a.students?.id));
    return targetRooms.map(room => {
      const all = allStudents.filter(s => normRoomKey(s.room) === normRoomKey(room));
      // ไม่นับคนที่คาดว่าจะลาออก — ยกเว้นวันนั้นมาเช็คชื่อ (นับเป็นคนมา)
      const inRoom = all.filter(s => !s.leaving || present.has(s.id));
      const absent = inRoom.filter(s => !present.has(s.id)).sort((a, b) => (a.number || 0) - (b.number || 0));
      return { room, total: inRoom.length, absent, leaving: all.length - inRoom.length };
    });
  }, [allStudents, attendance, filterRoom, rooms]);
  const absentCount = absentGroups.reduce((s, g) => s + g.absent.length, 0);
  const subjectName = (subjects.find(s => String(s.id) === String(filterSubject)) || {}).subject_name || "ทุกวิชา";
  const exportAbsentCSV = () => {
    const lines = [["ปีการศึกษา", "วันที่", "รายวิชา", "ห้อง", "เลขที่", "รหัสนักเรียน", "ชื่อ-นามสกุล"].join(",")];
    absentGroups.forEach(g => g.absent.forEach(s => lines.push([filterYear, filterDate, subjectName, g.room, s.number || "", s.student_code || "",
      `${s.prefix || ""}${s.first_name || ""} ${s.last_name || ""}`].map(c => `"${String(c).replace(/"/g, '""')}"`).join(","))));
    const url = URL.createObjectURL(new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url; a.download = `ไม่มาเรียน_${filterDate}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportCSV = () => {
    if (filtered.length === 0) {
      showToast("ไม่มีข้อมูลให้ดาวน์โหลด", "error");
      return;
    }

    const headers = ["ปีการศึกษา", "วันที่", "เวลา", "รหัสนักเรียน", "ชื่อ-นามสกุล", "ห้อง", "เลขที่", "รายวิชา", "สถานที่เรียน", "สถานะ", "ความมั่นใจ"];
    const rows = sorted.map(a => [
      a.academic_year || "",
      a.check_date,
      a.check_time,
      a.students?.student_code || "",
      `${a.students?.prefix || ""}${a.students?.first_name || ""} ${a.students?.last_name || ""}`,
      rowRoom(a),
      a.students?.number || "",
      a.subjects?.subject_name || "",
      rowLocation(a),
      a.status === "present" ? "มา" : a.status === "late" ? "สาย" : "ขาด",
      a.confidence ? (a.confidence * 100).toFixed(1) + "%" : "",
    ]);

    const BOM = "﻿";
    const csv = BOM + [headers.join(","), ...rows.map(r => r.map(c => `"${c}"`).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance_${filterDate || "all"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("ดาวน์โหลด CSV สำเร็จ", "success");
  };

  return (
    <div className="page-enter" style={{ maxWidth: 1100, margin: "0 auto", padding: "32px 20px" }}>
      <PageHeader
        title="รายงานการเข้าเรียน"
        subtitle="ดูสถิติและประวัติการเช็คชื่อ"
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-primary" onClick={openAbsent}>
              🙋 รายชื่อคนไม่มาเรียน
            </button>
            <button className="btn btn-ghost" onClick={() => setRandomOpen(true)}>
              🎲 สุ่มนักเรียน
            </button>
            <button className="btn btn-accent" onClick={handleExportCSV}>
              📥 ดาวน์โหลด CSV
            </button>
          </div>
        }
      />

      <Modal open={absentOpen} onClose={() => setAbsentOpen(false)} title="รายชื่อคนไม่มาเรียน" wide>
        <p style={{ marginTop: 0, fontSize: 13, color: "var(--text-dim)" }}>
          วันที่ <strong>{filterDate}</strong> · วิชา <strong>{subjectName}</strong> · {filterRoom ? <>ห้อง <strong>{filterRoom}</strong></> : "ทุกห้องที่มีการเช็คชื่อวันนี้"}
          {!filterSubject && <><br />⚠️ ยังไม่ได้เลือกวิชา — รายชื่อนี้คือคนที่ไม่ได้เช็คชื่อ <strong>วิชาใดเลย</strong> ในวันนั้น</>}
        </p>
        {absentLoading ? <LoadingSpinner /> : absentGroups.length === 0 ? (
          <p style={{ textAlign: "center", color: "var(--text-dim)", padding: 20 }}>ไม่มีการเช็คชื่อในวัน/วิชานี้ จึงไม่รู้ว่าเป็นห้องไหน — เลือกวันที่และวิชาที่มีการเช็คชื่อ</p>
        ) : (
          <>
            {absentGroups.map(g => (
              <div key={g.room} style={{ marginBottom: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 12px", borderRadius: 8, background: "var(--surface)", fontWeight: 700 }}>
                  <span>🏫 {g.room}</span>
                  <span style={{ fontSize: 13 }}>
                    มา <span style={{ color: "var(--success)" }}>{g.total - g.absent.length}</span> / {g.total} คน ·
                    ไม่มา <span style={{ color: "var(--danger)" }}>{g.absent.length}</span> คน
                    {g.leaving > 0 && <span style={{ color: "var(--text-dim)", fontWeight: 400 }}> · ไม่นับ {g.leaving} คน (คาดว่าจะลาออก)</span>}
                  </span>
                </div>
                {g.absent.length === 0 ? (
                  <p style={{ margin: "8px 12px", color: "var(--success)", fontSize: 14 }}>✓ มาครบทุกคน</p>
                ) : (
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                    <tbody>
                      {g.absent.map(s => (
                        <tr key={s.id} style={{ borderBottom: "1px solid var(--border)" }}>
                          <td style={{ ...rTdStyle, width: 60 }}>เลขที่ {s.number || "-"}</td>
                          <td style={{ ...rTdStyle, width: 80 }} className="mono">{s.student_code}</td>
                          <td style={rTdStyle}>{s.prefix}{s.first_name} {s.last_name}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            ))}
            <div style={{ display: "flex", gap: 8, justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
              <span style={{ fontSize: 13, color: "var(--text-dim)" }}>ไม่มาเรียนรวม {absentCount} คน</span>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn btn-ghost" onClick={() => setAbsentOpen(false)}>ปิด</button>
                <button className="btn btn-accent" disabled={!absentCount} onClick={exportAbsentCSV}>📥 ดาวน์โหลด CSV</button>
              </div>
            </div>
          </>
        )}
      </Modal>

      <Modal open={randomOpen} onClose={() => setRandomOpen(false)} title="สุ่มนักเรียนจากรายการที่แสดง" wide>
        <p style={{ marginTop: 0, fontSize: 13, color: "var(--text-dim)" }}>
          สุ่มจากคนที่เช็คชื่อตามตัวกรองตอนนี้: วันที่ <strong>{filterDate || "ทุกวัน"}</strong> · วิชา <strong>{subjectName}</strong> · {filterRoom ? <>ห้อง <strong>{filterRoom}</strong></> : "ทุกห้อง"}
        </p>
        <RandomPicker pool={randomPoolFromAttendance(filtered)}
          storeKey={`${filterDate || "any"}|${filterSubject || "all"}|${filterRoom || "all"}`}
          heading={[filterSubject && subjectName, filterRoom].filter(Boolean).join(" · ")} />
      </Modal>

      {/* Filters */}
      <Card style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <div className="field" style={{ minWidth: 130 }}>
            <label>ปีการศึกษา</label>
            <select className="select" value={filterYear} onChange={e => setFilterYear(e.target.value)}>
              {years.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
          <div className="field" style={{ minWidth: 160 }}>
            <label>วันที่</label>
            <input className="input" type="date" value={filterDate}
              onChange={e => setFilterDate(e.target.value)} />
          </div>
          <div className="field" style={{ flex: 1, minWidth: 180 }}>
            <label>รายวิชา</label>
            <select className="select" value={filterSubject}
              onChange={e => setFilterSubject(e.target.value)}>
              <option value="">ทุกวิชา</option>
              {subjects.map(s => (
                <option key={s.id} value={s.id}>{s.subject_code} - {s.subject_name}</option>
              ))}
            </select>
          </div>
          <div className="field" style={{ minWidth: 130 }}>
            <label>ห้อง</label>
            <select className="select" value={filterRoom}
              onChange={e => setFilterRoom(e.target.value)}>
              <option value="">ทุกห้อง</option>
              {rooms.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          <div className="field" style={{ minWidth: 190 }}>
            <label>สถานที่เรียน</label>
            <select className="select" value={filterLocation}
              onChange={e => setFilterLocation(e.target.value)}>
              <option value="">ทุกสถานที่</option>
              {LEARNING_LOCATIONS.map(l => <option key={l} value={l}>{l}</option>)}
              <option value="ไม่ระบุ">ไม่ระบุ (ข้อมูลเก่า)</option>
            </select>
          </div>
          <div className="field" style={{ minWidth: 190 }}>
            <label>เรียงลำดับ</label>
            <select className="select" value={sortBy}
              onChange={e => setSortBy(e.target.value)}>
              <option value="time-desc">เวลา (ล่าสุด → เก่า)</option>
              <option value="time-asc">เวลา (เก่า → ล่าสุด)</option>
              <option value="number">เลขที่ (ในแต่ละห้อง)</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, marginBottom: 20 }}>
        <StatCard icon="✅" label="เช็คชื่อทั้งหมด" value={stats.total} color="var(--success)" />
        {Object.entries(stats.byRoom).slice(0, 3).map(([room, count]) => (
          <StatCard key={room} icon="🏫" label={room} value={count} color="var(--primary)" />
        ))}
      </div>

      {/* Attendance table */}
      {loading ? <LoadingSpinner /> : filtered.length === 0 ? (
        <EmptyState icon="📊" title="ไม่พบข้อมูล" description="ไม่มีข้อมูลเช็คชื่อตามเงื่อนไขที่เลือก" />
      ) : (
        <Card style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border)", background: "var(--surface)" }}>
                  <th style={rThStyle}>#</th>
                  <th style={rThStyle}>เวลา</th>
                  <th style={rThStyle}>รูป</th>
                  <th style={rThStyle}>รหัส</th>
                  <th style={rThStyle}>ชื่อ-นามสกุล</th>
                  <th style={rThStyle}>ห้อง</th>
                  <th style={rThStyle}>เลขที่</th>
                  <th style={rThStyle}>รายวิชา</th>
                  <th style={rThStyle}>สถานที่</th>
                  <th style={rThStyle}>สถานะ</th>
                  <th style={rThStyle}>ความมั่นใจ</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((a, i) => (
                  <tr key={a.id} style={{ borderBottom: "1px solid var(--border)" }}>
                    <td style={rTdStyle}>{i + 1}</td>
                    <td style={rTdStyle}>
                      <span className="mono" style={{ fontSize: 13 }}>
                        {a.check_time ? a.check_time.substring(0, 5) : "-"}
                      </span>
                    </td>
                    <td style={rTdStyle}>
                      {a.students?.photo_url ? (
                        <img src={a.students.photo_url} style={{
                          width: 36, height: 36, borderRadius: 8, objectFit: "cover",
                        }} />
                      ) : <span>👤</span>}
                    </td>
                    <td style={rTdStyle}>
                      <span className="mono" style={{ fontSize: 13 }}>{a.students?.student_code}</span>
                    </td>
                    <td style={rTdStyle}>
                      {a.students?.prefix}{a.students?.first_name} {a.students?.last_name}
                    </td>
                    <td style={rTdStyle}>{rowRoom(a)}</td>
                    <td style={rTdStyle}>{a.students?.number}</td>
                    <td style={rTdStyle}>
                      <span style={{ fontSize: 12 }}>
                        {a.subjects?.subject_code} {a.subjects?.subject_name}
                      </span>
                    </td>
                    <td style={rTdStyle}>
                      <span style={{ fontSize: 12, color: a.location ? "var(--text)" : "var(--text-dim)" }}>
                        {rowLocation(a)}
                      </span>
                    </td>
                    <td style={rTdStyle}>
                      <span className="status s-done" style={{ height: 24, fontSize: 11 }}>
                        <span className="pulse"></span>
                        {a.status === "present" ? "มา" : a.status === "late" ? "สาย" : "ขาด"}
                      </span>
                    </td>
                    <td style={rTdStyle}>
                      {a.confidence ? (
                        <span style={{
                          color: a.confidence > 0.7 ? "var(--success)" : a.confidence > 0.5 ? "var(--warn)" : "var(--danger)",
                          fontWeight: 600, fontSize: 13,
                        }}>
                          {(a.confidence * 100).toFixed(1)}%
                        </span>
                      ) : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

const rThStyle = { padding: "12px 12px", textAlign: "left", fontSize: 12, color: "var(--text-dim)", textTransform: "uppercase", letterSpacing: "0.04em", fontWeight: 600, whiteSpace: "nowrap" };
const rTdStyle = { padding: "10px 12px", verticalAlign: "middle" };
