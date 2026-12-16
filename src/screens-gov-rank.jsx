/* ===== จัดลำดับคะแนนสอบพนักงานราชการ =====
   กรอกเหมือนตาราง Excel: รหัสสอบ, ชื่อ-นามสกุล, ภาค ก ข ค (คะแนนเต็มกำหนดได้ต่อชุด ค่าเริ่มต้น 100/100/50) → ลำดับขึ้นเอง
   เกณฑ์: คะแนนรวมมาก → ภาค ก มาก → ภาค ข มาก → ภาค ค มาก → รหัสสอบน้อย (สมัครก่อน)
   ข้อมูลเก็บในเบราว์เซอร์เครื่องนี้เท่านั้น (localStorage) — ไม่ขึ้นฐานข้อมูล · สำรอง/ย้ายเครื่องด้วยการส่งออก-นำเข้าไฟล์ */

const GOV_PARTS = [
  { key: "a", label: "ภาค ก", max: 100 },
  { key: "b", label: "ภาค ข", max: 100 },
  { key: "c", label: "ภาค ค", max: 50 },
];
const GOV_STORE = "govRank:v1";
// รหัสสอบที่ขึ้นต้นด้วย 0 (เช่น 01001) — ส่งออก CSV เป็น ="01001" ไม่งั้น Excel ตัด 0 ข้างหน้าทิ้ง
const govCodeCsv = (code) => /^0\d/.test(String(code || "").trim()) ? `="${String(code).trim()}"` : (code || "");
const govNewRow = () => ({ id: Math.random().toString(36).slice(2), code: "", name: "", a: "", b: "", c: "" });
const govNewSheet = (name) => ({ id: Math.random().toString(36).slice(2), name, rows: [govNewRow()] });

const govNum = (v) => (v === "" || v === null || v === undefined || isNaN(Number(v))) ? null : Number(v);
// คะแนนเต็มของแต่ละภาค กำหนดได้ต่อชุด (sheet.max) — ไม่กำหนด = ค่าเริ่มต้น 100/100/50
const govParts = (sheet) => GOV_PARTS.map(p => {
  const m = govNum(sheet && sheet.max && sheet.max[p.key]);
  return { ...p, max: m !== null && m > 0 ? m : p.max };
});
const govFullTotal = (parts) => parts.reduce((s, p) => s + p.max, 0);
const govRowError = (r, parts = GOV_PARTS) => parts
  .filter(p => r[p.key] !== "" && (govNum(r[p.key]) === null || govNum(r[p.key]) < 0 || govNum(r[p.key]) > p.max))
  .map(p => p.key);
const govComplete = (r, parts = GOV_PARTS) => parts.every(p => govNum(r[p.key]) !== null) && govRowError(r, parts).length === 0;
const govTotal = (r) => GOV_PARTS.reduce((s, p) => s + (govNum(r[p.key]) || 0), 0);

// เรียงตามเกณฑ์ — คืน Map id → ลำดับ (เฉพาะแถวที่กรอกคะแนนครบ)
function govRanking(rows, parts = GOV_PARTS) {
  const done = rows.filter(r => govComplete(r, parts));
  done.sort((x, y) =>
    (govTotal(y) - govTotal(x)) ||
    (govNum(y.a) - govNum(x.a)) ||
    (govNum(y.b) - govNum(x.b)) ||
    (govNum(y.c) - govNum(x.c)) ||
    String(x.code).trim().localeCompare(String(y.code).trim(), "th", { numeric: true }));
  const rank = {};
  done.forEach((r, i) => { rank[r.id] = i + 1; });
  return { rank, ordered: done };
}

function ScreenGovRank({ showToast }) {
  const [store, setStore] = React.useState(() => {
    try {
      const s = JSON.parse(localStorage.getItem(GOV_STORE));
      if (s && s.sheets && s.sheets.length) return s;
    } catch (e) { /* ใช้ค่าเริ่มต้น */ }
    const first = govNewSheet("ตำแหน่งที่ 1");
    return { current: first.id, sheets: [first] };
  });
  const [view, setView] = React.useState("entry"); // entry = ลำดับที่กรอก, rank = เรียงตามลำดับ
  const [checkinPrint, setCheckinPrint] = React.useState("signin"); // signin | notice
  const [pasteOpen, setPasteOpen] = React.useState(false);
  const [pasteText, setPasteText] = React.useState("");
  const [pasteMode, setPasteMode] = React.useState("score"); // score = วางคะแนน, roster = นำเข้ารายชื่อผู้เข้าสอบ
  const rosterFileRef = React.useRef(null);
  const openPaste = (mode) => { setPasteMode(mode); setPasteOpen(true); };
  const fileRef = React.useRef(null);

  // บันทึกอัตโนมัติทุกครั้งที่แก้
  React.useEffect(() => {
    try { localStorage.setItem(GOV_STORE, JSON.stringify(store)); }
    catch (e) { showToast("บันทึกในเครื่องไม่สำเร็จ — กรุณาส่งออกไฟล์เก็บไว้", "error"); }
  }, [store]);

  const sheet = store.sheets.find(s => s.id === store.current) || store.sheets[0];
  const rows = sheet.rows;
  const updateSheet = (fn) => setStore(st => ({ ...st, sheets: st.sheets.map(s => s.id === sheet.id ? fn(s) : s) }));
  const setRows = (fn) => updateSheet(s => ({ ...s, rows: typeof fn === "function" ? fn(s.rows) : fn }));
  const setCell = (id, key, val) => setRows(rs => rs.map(r => r.id === id ? { ...r, [key]: val } : r));

  const parts = govParts(sheet);
  const fullTotal = govFullTotal(parts);
  const maxKey = parts.map(p => p.max).join("/");
  const { rank, ordered } = React.useMemo(() => govRanking(rows, parts), [rows, maxKey]);
  const setMax = (key, val) => updateSheet(s => ({ ...s, max: { ...(s.max || {}), [key]: val } }));
  const maxInput = (p) => (sheet.max && sheet.max[p.key] !== undefined) ? sheet.max[p.key] : String(p.max);
  const dupCodes = React.useMemo(() => {
    const seen = {}, dup = new Set();
    rows.forEach(r => { const c = String(r.code).trim(); if (!c) return; if (seen[c]) dup.add(c); seen[c] = true; });
    return dup;
  }, [rows]);
  const shown = view === "rank"
    ? [...ordered, ...rows.filter(r => !rank[r.id])]
    : rows;

  // ---- จัดการชุดข้อมูล (แยกตามตำแหน่ง/รอบสอบ) ----
  const addSheet = () => {
    const name = prompt("ชื่อชุดใหม่ (เช่น ตำแหน่ง / รอบสอบ)", `ตำแหน่งที่ ${store.sheets.length + 1}`);
    if (!name || !name.trim()) return;
    const s = govNewSheet(name.trim());
    setStore(st => ({ current: s.id, sheets: [...st.sheets, s] }));
  };
  const renameSheet = () => {
    const name = prompt("เปลี่ยนชื่อชุดนี้", sheet.name);
    if (!name || !name.trim()) return;
    updateSheet(s => ({ ...s, name: name.trim() }));
  };
  const deleteSheet = () => {
    if (store.sheets.length === 1) { showToast("ต้องมีอย่างน้อย 1 ชุด", "error"); return; }
    if (!confirm(`ลบชุด "${sheet.name}" (${rows.length} คน) หรือไม่?\nกู้คืนไม่ได้ ถ้ายังไม่ได้ส่งออกไฟล์เก็บไว้`)) return;
    setStore(st => {
      const sheets = st.sheets.filter(s => s.id !== sheet.id);
      return { current: sheets[0].id, sheets };
    });
  };
  const deleteRow = (r) => {
    if ((r.code || r.name) && !confirm(`ลบแถว ${r.code || ""} ${r.name || ""} หรือไม่?`)) return;
    setRows(rs => rs.length === 1 ? [govNewRow()] : rs.filter(x => x.id !== r.id));
  };

  // ---- วางจาก Excel: แต่ละบรรทัด = รหัสสอบ, ชื่อ-นามสกุล, ก, ข, ค (คั่นด้วย Tab หรือ ,) ----
  // หาคอลัมน์อัตโนมัติ: ช่องแรกที่มีตัวอักษร = ชื่อ (ชื่อ/นามสกุลแยกคอลัมน์ก็รวมให้),
  // ช่องก่อนหน้าชื่อ = รหัสสอบ (ถ้ามีคอลัมน์ลำดับนำหน้าจะข้ามไปเอง), ตัวเลข 3 ช่องหลังชื่อ = ก ข ค
  const parseLines = (text) => text.split(/\r?\n/).filter(l => l.trim()).map(l => {
    const cells = (l.includes("\t") ? l.split("\t") : l.split(",")).map(v => {
      let x = (v || "").trim().replace(/^"|"$/g, "").trim();
      if (/^=/.test(x)) x = x.replace(/^=/, "").replace(/"/g, "").trim(); // ="01001" จากไฟล์ที่ส่งออก
      return x;
    });
    const isText = (v) => /[A-Za-z฀-๿]/.test(v);
    let ni = cells.findIndex(isText);
    if (ni < 0) return null;
    let code = ni > 0 ? cells[ni - 1] : "";
    // รหัสสอบที่มีตัวอักษร เช่น A001 / ก-0001 แล้วตามด้วยชื่อ
    if (/^[A-Za-zก-ฮ]{1,3}[-\s]?\d+$/.test(cells[ni]) && isText(cells[ni + 1] || "")) { code = cells[ni]; ni++; }
    let j = ni;
    const nameParts = [];
    // หยุดที่คอลัมน์สถานะของไฟล์รายงานตัวที่ส่งออก (มาสอบ/ขาดสอบ/...) ไม่ให้ไปต่อท้ายชื่อ
    while (j < cells.length && isText(cells[j]) && !/^(มาสอบ|ขาดสอบ|บัตรประชาชน|กรรมการบันทึก)$/.test(cells[j])) nameParts.push(cells[j++]);
    if (pasteMode === "roster") return { ...govNewRow(), code, name: nameParts.join(" ") }; // นำเข้ารายชื่อ: ไม่เอาคะแนน
    const nums = cells.slice(j).filter(v => v !== "").map(v => v.replace(/[^\d.]/g, ""));
    return { ...govNewRow(), code, name: nameParts.join(" "), a: nums[0] || "", b: nums[1] || "", c: nums[2] || "" };
  }).filter(r => r && (r.code || r.name))
    // ข้ามแถวหัวตาราง
    .filter(r => !/รหัส|code|ชื่อ/i.test(r.code + " " + r.name));
  const doPaste = (replace) => {
    const add = parseLines(pasteText);
    if (!add.length) { showToast("ไม่พบข้อมูล — วางเป็นคอลัมน์: รหัสสอบ, ชื่อ-นามสกุล, ภาค ก, ภาค ข, ภาค ค", "error"); return; }
    const has = rows.filter(r => r.code || r.name || r.a || r.b || r.c);
    if (replace && has.length && !confirm(`แทนที่ข้อมูลเดิม ${has.length} คน ด้วยข้อมูลใหม่ ${add.length} คน หรือไม่?${pasteMode === "roster" ? "\n(คะแนนและการรายงานตัวเดิมจะหายทั้งหมด)" : ""}`)) return;
    let list = add, skipped = 0;
    if (!replace && pasteMode === "roster") {
      // นำเข้ารายชื่อ: ข้ามคนที่มีรหัสสอบนี้อยู่แล้ว (กันนำเข้าซ้ำ)
      const codes = new Set(has.map(r => String(r.code).trim()).filter(Boolean));
      list = add.filter(r => !r.code || !codes.has(String(r.code).trim()));
      skipped = add.length - list.length;
    }
    setRows(replace ? list : [...has, ...list]);
    setPasteText(""); setPasteOpen(false);
    showToast(`${replace ? "แทนที่ด้วย" : "เพิ่ม"} ${list.length} คนแล้ว${skipped ? ` · ข้าม ${skipped} คนที่มีรหัสสอบอยู่แล้ว` : ""}`, "success");
  };
  const clearRows = () => {
    const has = rows.filter(r => r.code || r.name || r.a || r.b || r.c).length;
    if (!has) return;
    if (!confirm(`ล้างข้อมูลทั้งหมดในชุด "${sheet.name}" (${has} คน) หรือไม่?\n\nกู้คืนไม่ได้ — ถ้ายังต้องการข้อมูล กด "ยกเลิก" แล้วกด "สำรองข้อมูล" หรือ "ส่งออก Excel" ก่อน`)) return;
    setRows([govNewRow()]);
    showToast("ล้างข้อมูลแล้ว", "success");
  };

  // ---- ส่งออก / นำเข้า ----
  const download = (name, text, type) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const exportCSV = () => {
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [["ลำดับ", "รหัสสอบ", "ชื่อ-นามสกุล", ...parts.map(p => `${p.label} (${p.max})`), `รวม (${fullTotal})`].map(q).join(",")];
    [...ordered, ...rows.filter(r => !rank[r.id] && (r.code || r.name))].forEach(r => {
      lines.push([rank[r.id] || "", govCodeCsv(r.code), r.name, r.a, r.b, r.c, govComplete(r, parts) ? govTotal(r) : ""].map(q).join(","));
    });
    download(`ลำดับคะแนน_${sheet.name}.csv`, "﻿" + lines.join("\r\n"), "text/csv;charset=utf-8");
  };
  const exportBackup = () => {
    download(`สำรองจัดลำดับคะแนน_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(store, null, 1), "application/json");
  };
  const importFile = (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      const text = String(rd.result).replace(/^﻿/, "");
      if (f.name.toLowerCase().endsWith(".json")) {
        try {
          const s = JSON.parse(text);
          if (!s.sheets || !s.sheets.length) throw new Error("รูปแบบไฟล์ไม่ถูกต้อง");
          if (!confirm(`นำเข้าไฟล์สำรอง (${s.sheets.length} ชุด) แทนข้อมูลทั้งหมดในเครื่องนี้หรือไม่?`)) return;
          setStore(s); showToast("นำเข้าไฟล์สำรองแล้ว", "success");
        } catch (err) { showToast("อ่านไฟล์ไม่ได้: " + err.message, "error"); }
      } else {
        // CSV: ถ้ามีคอลัมน์ลำดับนำหน้า (ไฟล์ที่ส่งออกจากหน้านี้) ให้ตัดทิ้ง
        const lines = text.split(/\r?\n/).filter(Boolean);
        const header = lines[0] || "";
        const body = /ลำดับ/.test(header)
          ? lines.slice(1).map(l => l.split(",").slice(1).join(",")).join("\n")
          : text;
        setPasteText(body); setPasteOpen(true); // pasteMode ถูกตั้งก่อนเปิดไฟล์
      }
    };
    rd.readAsText(f, "utf-8");
  };

  const cellStyle = { padding: 4, borderBottom: "1px solid var(--border)" };
  const inputStyle = (bad) => ({
    width: "100%", padding: "6px 8px", borderRadius: 6, fontSize: 14,
    border: `1px solid ${bad ? "var(--danger)" : "var(--border)"}`,
    background: bad ? "var(--danger-soft)" : "#fff", color: "var(--text)",
  });
  const doneCount = ordered.length;

  return (
    <div className="page-enter" style={{ maxWidth: 1100, margin: "0 auto", padding: "32px 20px" }}>
      <PageHeader title="จัดลำดับคะแนนสอบ" subtitle="คะแนนสอบพนักงานราชการ ภาค ก ข ค — ลำดับคำนวณให้อัตโนมัติ"
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-accent" onClick={exportCSV}><i className="fa-solid fa-file-excel" /> ส่งออก Excel</button>
            <button className="btn btn-ghost" onClick={() => window.print()}><i className="fa-solid fa-print" /> พิมพ์</button>
          </div>
        } />

      {/* ชุดข้อมูล */}
      <Card style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div className="field" style={{ marginBottom: 0, flex: 1, minWidth: 200 }}>
            <label>ชุดข้อมูล (ตำแหน่ง / รอบสอบ)</label>
            <select className="select" value={sheet.id} onChange={e => setStore(st => ({ ...st, current: e.target.value }))}>
              {store.sheets.map(s => <option key={s.id} value={s.id}>{s.name} ({s.rows.filter(r => r.code || r.name).length} คน)</option>)}
            </select>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={addSheet}>+ ชุดใหม่</button>
          <button className="btn btn-ghost btn-sm" onClick={renameSheet}>✏️ เปลี่ยนชื่อ</button>
          <button className="btn btn-ghost btn-sm" style={{ color: "var(--danger)" }} onClick={deleteSheet}>🗑️ ลบชุด</button>
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", marginTop: 12, padding: "10px 12px", borderRadius: 8, background: "var(--surface)" }}>
          <strong style={{ fontSize: 13 }}>คะแนนเต็มของชุดนี้:</strong>
          {parts.map(p => (
            <label key={p.key} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              {p.label}
              <input className="input" inputMode="decimal" style={{ width: 70, padding: "4px 8px", textAlign: "center" }}
                value={maxInput(p)} onChange={e => setMax(p.key, e.target.value.replace(/[^\d.]/g, ""))} />
            </label>
          ))}
          <span style={{ fontSize: 13, color: "var(--text-dim)" }}>รวม <strong style={{ color: "var(--primary)" }}>{+fullTotal.toFixed(2)}</strong> คะแนน</span>
        </div>
        <p style={{ margin: "12px 0 0", fontSize: 12, color: "var(--text-dim)" }}>
          🔒 ข้อมูลเก็บในเบราว์เซอร์ของเครื่องนี้เท่านั้น (ไม่ขึ้นอินเทอร์เน็ต) · บันทึกอัตโนมัติ ·
          ล้างข้อมูลเบราว์เซอร์/ย้ายเครื่องแล้วข้อมูลจะหาย — กด <strong>สำรองข้อมูล</strong> เก็บไฟล์ไว้เสมอ
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          <button className="btn btn-ghost btn-sm" onClick={exportBackup}><i className="fa-solid fa-download" /> สำรองข้อมูล (ทุกชุด)</button>
          <button className="btn btn-ghost btn-sm" onClick={() => { setPasteMode("score"); fileRef.current && fileRef.current.click(); }}><i className="fa-solid fa-upload" /> นำเข้าไฟล์ (.csv / ไฟล์สำรอง)</button>
          <input ref={fileRef} type="file" accept=".csv,.json,.txt" style={{ display: "none" }} onChange={importFile} />
        </div>
      </Card>

      {/* สรุป + มุมมอง */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        <button className={`btn btn-sm ${view === "entry" ? "btn-primary" : "btn-ghost"}`} onClick={() => setView("entry")}>ลำดับที่กรอก</button>
        <button className={`btn btn-sm ${view === "rank" ? "btn-primary" : "btn-ghost"}`} onClick={() => setView("rank")}>🏆 เรียงตามลำดับคะแนน</button>
        <button className={`btn btn-sm ${view === "checkin" ? "btn-primary" : "btn-ghost"}`} onClick={() => setView("checkin")}>📋 รายงานตัววันสอบ</button>
        <span style={{ fontSize: 13, color: "var(--text-dim)", marginLeft: "auto" }}>
          จัดลำดับแล้ว {doneCount} คน{rows.length - doneCount > 0 ? ` · กรอกไม่ครบ ${rows.filter(r => !rank[r.id] && (r.code || r.name)).length} คน` : ""}
        </span>
      </div>
      {dupCodes.size > 0 && (
        <p style={{ margin: "0 0 12px", padding: "8px 12px", borderRadius: 8, background: "var(--danger-soft)", color: "var(--danger)", fontSize: 13 }}>
          ⚠️ รหัสสอบซ้ำ: {[...dupCodes].join(", ")}
        </p>
      )}

      {view === "checkin" ? (
        <GovCheckin rows={rows} setRows={setRows} sheetName={sheet.name} showToast={showToast}
          onImport={() => openPaste("roster")}
          onImportFile={() => { setPasteMode("roster"); fileRef.current && fileRef.current.click(); }}
          onPrint={(d) => { setCheckinPrint(d); setTimeout(() => window.print(), 100); }} />
      ) : (<>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14, minWidth: 820 }}>
            <thead>
              <tr style={{ background: "var(--surface)" }}>
                <th style={govTh}>#</th>
                <th style={{ ...govTh, width: 120 }}>รหัสสอบ</th>
                <th style={govTh}>ชื่อ-นามสกุล</th>
                {parts.map(p => <th key={p.key} style={{ ...govTh, width: 96 }}>{p.label} ({p.max})</th>)}
                <th style={{ ...govTh, width: 80 }}>รวม ({fullTotal})</th>
                <th style={{ ...govTh, width: 72 }}>ลำดับ</th>
                <th style={{ ...govTh, width: 40 }}></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r, i) => {
                const errs = govRowError(r, parts);
                const complete = govComplete(r, parts);
                const rk = rank[r.id];
                return (
                  <tr key={r.id} style={{ background: rk && rk <= 3 ? "var(--primary-soft)" : undefined }}>
                    <td style={{ ...cellStyle, color: "var(--text-mute)", textAlign: "center", fontSize: 12 }}>{i + 1}</td>
                    <td style={cellStyle}>
                      <input style={inputStyle(dupCodes.has(String(r.code).trim()))} className="mono" value={r.code}
                        onChange={e => setCell(r.id, "code", e.target.value)} />
                    </td>
                    <td style={cellStyle}>
                      <input style={inputStyle(false)} value={r.name} onChange={e => setCell(r.id, "name", e.target.value)} />
                    </td>
                    {parts.map(p => (
                      <td key={p.key} style={cellStyle}>
                        <input style={{ ...inputStyle(errs.includes(p.key)), textAlign: "center" }} inputMode="decimal"
                          title={errs.includes(p.key) ? `ต้องอยู่ระหว่าง 0–${p.max}` : ""}
                          value={r[p.key]} onChange={e => setCell(r.id, p.key, e.target.value.replace(/[^\d.]/g, ""))} />
                      </td>
                    ))}
                    <td style={{ ...cellStyle, textAlign: "center", fontWeight: 700 }}>{complete ? +govTotal(r).toFixed(2) : "-"}</td>
                    <td style={{ ...cellStyle, textAlign: "center", fontWeight: 800, fontSize: 16, color: rk ? "var(--primary)" : "var(--text-mute)" }}>
                      {rk || "-"}
                    </td>
                    <td style={cellStyle}>
                      <button className="btn btn-ghost btn-sm" style={{ color: "var(--danger)", padding: "0 8px" }} onClick={() => deleteRow(r)}>✕</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", padding: 12 }}>
          <button className="btn btn-primary btn-sm" onClick={() => { setView("entry"); setRows(rs => [...rs, govNewRow()]); }}>+ เพิ่มผู้สอบ</button>
          <button className="btn btn-ghost btn-sm" onClick={() => openPaste("score")}><i className="fa-solid fa-paste" /> วางจาก Excel</button>
          <button className="btn btn-ghost btn-sm" style={{ color: "var(--danger)", marginLeft: "auto" }} onClick={clearRows}><i className="fa-solid fa-eraser" /> ล้างข้อมูลทั้งหมด</button>
        </div>
      </Card>

      <p style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 12, lineHeight: 1.7 }}>
        เกณฑ์จัดลำดับ: คะแนนรวมมากกว่า → ถ้าเท่ากันดู <strong>ภาค ก</strong> → <strong>ภาค ข</strong> → <strong>ภาค ค</strong> →
        ถ้ายังเท่ากันทั้งหมด <strong>รหัสสอบน้อยกว่า (สมัครก่อน)</strong> ได้ลำดับก่อน · ลำดับขึ้นเฉพาะผู้ที่กรอกคะแนนครบ 3 ภาค ·
        ช่องสีแดง = คะแนนเกินเต็มหรือรหัสสอบซ้ำ
      </p>
      </>)}

      <Modal open={pasteOpen} onClose={() => setPasteOpen(false)} title={pasteMode === "roster" ? "นำเข้ารายชื่อผู้เข้าสอบ" : "วางข้อมูลจาก Excel"}>
        {pasteMode === "roster" ? (
        <p style={{ fontSize: 13, color: "var(--text-dim)", marginTop: 0, lineHeight: 1.7 }}>
          ใน Excel เลือก 2 คอลัมน์: <strong>รหัสสอบ · ชื่อ-นามสกุล</strong> (ยังไม่ต้องมีคะแนน) → กด Ctrl+C แล้วมาวางในช่องนี้ (Ctrl+V)
          <br />มีคอลัมน์ลำดับนำหน้า หรือแยกชื่อ/นามสกุลคนละคอลัมน์ก็วางได้ · กด "เพิ่มต่อท้าย" จะข้ามคนที่มีรหัสสอบอยู่แล้วให้เอง
          <br /><button className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={() => fileRef.current && fileRef.current.click()}>
            <i className="fa-solid fa-upload" /> หรือเลือกไฟล์ .csv</button>
        </p>
        ) : (
        <p style={{ fontSize: 13, color: "var(--text-dim)", marginTop: 0 }}>
          ใน Excel เลือก 5 คอลัมน์เรียงกัน: <strong>รหัสสอบ · ชื่อ-นามสกุล · ภาค ก · ภาค ข · ภาค ค</strong> → กด Ctrl+C แล้วมาวางในช่องนี้ (Ctrl+V)
          <br />มีคอลัมน์ลำดับนำหน้า หรือแยกชื่อ/นามสกุลคนละคอลัมน์ก็วางได้ ระบบจัดคอลัมน์ให้เอง
        </p>
        )}
        <textarea className="textarea" style={{ minHeight: 200, fontFamily: "var(--mono)", fontSize: 13 }}
          value={pasteText} onChange={e => setPasteText(e.target.value)} placeholder={pasteMode === "roster" ? "0001\tนายสมชาย ใจดี\n0002\tนางสาวสมศรี มีสุข" : "0001\tนายสมชาย ใจดี\t80\t75\t40"} />
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12 }}>
          <button className="btn btn-ghost" onClick={() => setPasteOpen(false)}>ยกเลิก</button>
          <button className="btn btn-accent" onClick={() => doPaste(true)}>แทนที่ข้อมูลเดิม</button>
          <button className="btn btn-primary" onClick={() => doPaste(false)}>{pasteMode === "roster" ? "เพิ่มต่อท้ายรายชื่อ" : "เพิ่มต่อท้ายตาราง"}</button>
        </div>
      </Modal>

      {/* ฉบับพิมพ์: เรียงตามลำดับ */}
      {ReactDOM.createPortal(
        <div className="print-root">
          {view === "checkin" ? (checkinPrint === "notice" ? <GovCheckinNoticeSheet sheetName={sheet.name} /> : <GovSigninSheet rows={rows} sheetName={sheet.name} />) :
          <div style={{ fontFamily: "'IBM Plex Sans Thai', sans-serif", color: "#000", padding: "10mm" }}>
            <h2 style={{ textAlign: "center", margin: "0 0 4px", fontSize: "16pt" }}>ผลการจัดลำดับคะแนนสอบ</h2>
            <div style={{ textAlign: "center", marginBottom: "6mm", fontSize: "12pt" }}>{sheet.name}</div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "11pt" }}>
              <thead>
                <tr>{["ลำดับ", "รหัสสอบ", "ชื่อ-นามสกุล", ...parts.map(p => `${p.label} (${p.max})`), `รวม (${fullTotal})`].map(h =>
                  <th key={h} style={govPrintCell}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {ordered.map(r => (
                  <tr key={r.id}>
                    <td style={{ ...govPrintCell, textAlign: "center" }}>{rank[r.id]}</td>
                    <td style={govPrintCell}>{r.code}</td>
                    <td style={govPrintCell}>{r.name}</td>
                    {parts.map(p => <td key={p.key} style={{ ...govPrintCell, textAlign: "center" }}>{r[p.key]}</td>)}
                    <td style={{ ...govPrintCell, textAlign: "center", fontWeight: 700 }}>{+govTotal(r).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>}
        </div>, document.body)}
    </div>
  );
}

const govTh = { padding: "10px 8px", textAlign: "center", fontSize: 12, color: "var(--text-dim)", fontWeight: 600, whiteSpace: "nowrap", borderBottom: "1px solid var(--border)" };
const govPrintCell = { border: "0.3mm solid #000", padding: "2mm 3mm" };

/* ===== รายงานตัววันสอบ (เสียบบัตรประชาชน → จับคู่ชื่อกับรายชื่อในชุด) =====
   เก็บแค่เวลารายงานตัวในแถว (checkin, checkin_via) — รูปจากบัตรแสดงชั่วคราว ไม่บันทึก */
const GOV_PREFIX_RE = /^(ว่าที่\s*(ร้อยตรี|ร\.ต\.)\s*(หญิง)?|นางสาว|น\.ส\.|นาง|นาย|เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|ดร\.)\s*/;
const govNameKey = (s) => String(s || "").trim().replace(GOV_PREFIX_RE, "").replace(/[\s.]/g, "");
const govCodeSort = (a, b) => String(a.code).trim().localeCompare(String(b.code).trim(), "th", { numeric: true });
const govTime = (iso) => iso ? new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" }) : "";

const GOV_CHECKIN_NOTICE = {
  title: "แจ้งการใช้ข้อมูลจากบัตรประชาชน — รายงานตัวผู้เข้าสอบ",
  purpose: "ยืนยันตัวตนผู้เข้าสอบในวันสอบ โดยเทียบชื่อในบัตรกับบัญชีรายชื่อผู้มีสิทธิ์สอบ และให้กรรมการเทียบรูปบนบัตรกับใบหน้าผู้เข้าสอบ เพื่อป้องกันการสอบแทน",
  keep: "รูปบนบัตรแสดงบนจอชั่วคราวเท่านั้น ไม่บันทึก · บันทึกเฉพาะสถานะ \"มาสอบ\" และเวลารายงานตัว ไว้ในคอมพิวเตอร์เครื่องนี้ (ไม่ส่งขึ้นอินเทอร์เน็ต) ใช้ประกอบการดำเนินการสอบและประกาศผล แล้วลบเมื่อเสร็จสิ้นกระบวนการสรรหา",
};

function GovCheckin({ rows, setRows, sheetName, showToast, onPrint, onImport, onImportFile }) {
  const [last, setLast] = React.useState(null); // { card, matchIds }
  const [search, setSearch] = React.useState("");
  const [filter, setFilter] = React.useState("all"); // all | in | out
  const [auto, setAuto] = React.useState(() => { try { return localStorage.getItem("govCheckinAuto") === "1"; } catch (e) { return false; } });
  const people = rows.filter(r => r.code || r.name);

  const setCheckin = (id, on, via) => setRows(rs => rs.map(r => r.id === id
    ? { ...r, checkin: on ? new Date().toISOString() : "", checkin_via: on ? via : "" } : r));

  const reader = useIdCardReader((card) => {
    const key = govNameKey(card.first_name + card.last_name);
    const matches = people.filter(r => { const k = govNameKey(r.name); return k && (k === key || k.endsWith(key)); });
    setLast({ card, matchIds: matches.map(r => r.id) });
    if (!matches.length) { showToast(`ไม่พบ ${card.first_name} ${card.last_name} ในรายชื่อชุดนี้`, "error"); return; }
    if (auto && matches.length === 1 && !matches[0].checkin) {
      setCheckin(matches[0].id, true, "card");
      showToast(`รายงานตัวแล้ว: ${matches[0].code} ${matches[0].name}`, "success");
    }
  });

  const inCount = people.filter(r => r.checkin).length;
  const q = search.trim().toLowerCase();
  const list = people.filter(r => (!q || `${r.code} ${r.name}`.toLowerCase().includes(q))
    && (filter === "all" || (filter === "in" ? r.checkin : !r.checkin))).sort(govCodeSort);
  const lastMatches = last ? last.matchIds.map(id => rows.find(r => r.id === id)).filter(Boolean) : [];

  const exportCSV = () => {
    const qq = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [["รหัสสอบ", "ชื่อ-นามสกุล", "สถานะ", "เวลารายงานตัว", "วิธี"].map(qq).join(",")];
    [...people].sort(govCodeSort).forEach(r => lines.push([govCodeCsv(r.code), r.name, r.checkin ? "มาสอบ" : "ขาดสอบ",
      r.checkin ? new Date(r.checkin).toLocaleString("th-TH") : "", r.checkin_via === "card" ? "บัตรประชาชน" : r.checkin ? "กรรมการบันทึก" : ""].map(qq).join(",")));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `รายงานตัว_${sheetName}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const clearAll = () => {
    if (!inCount || !confirm(`ล้างการรายงานตัวทั้งหมด ${inCount} คน ในชุด "${sheetName}" หรือไม่?\n(คะแนนไม่หาย)`)) return;
    setRows(rs => rs.map(r => ({ ...r, checkin: "", checkin_via: "" })));
  };

  return (
    <>
      <Card style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
          <div style={{ fontSize: 15 }}>
            มาสอบแล้ว <strong style={{ color: "var(--success)", fontSize: 22 }}>{inCount}</strong> / {people.length} คน ·
            ยังไม่มา <strong style={{ color: "var(--danger)" }}>{people.length - inCount}</strong> คน
          </div>
          <label style={{ marginLeft: "auto", fontSize: 13, display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }}>
            <input type="checkbox" checked={auto} onChange={e => { setAuto(e.target.checked); try { localStorage.setItem("govCheckinAuto", e.target.checked ? "1" : "0"); } catch (er) {} }} />
            ยืนยันอัตโนมัติเมื่อชื่อตรง (ไม่ต้องกดปุ่ม)
          </label>
        </div>
        <IdCardPanel reader={reader} notice={GOV_CHECKIN_NOTICE} />
        {last && (
          <div style={{ display: "flex", gap: 16, alignItems: "flex-start", flexWrap: "wrap", padding: 12, borderRadius: 10,
            border: `2px solid ${lastMatches.length ? "var(--success)" : "var(--danger)"}` }}>
            {last.card.photo
              ? <img src={last.card.photo} style={{ width: 120, height: 144, objectFit: "cover", borderRadius: 8, border: "1px solid var(--border)" }} />
              : <div style={{ width: 120, height: 144, borderRadius: 8, background: "var(--surface)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 40 }}>👤</div>}
            <div style={{ flex: 1, minWidth: 220 }}>
              <div style={{ fontSize: 12, color: "var(--text-dim)" }}>ชื่อจากบัตรประชาชน</div>
              <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>{last.card.prefix}{last.card.first_name} {last.card.last_name}</div>
              {!lastMatches.length && (
                <div style={{ color: "var(--danger)", fontWeight: 600 }}>❌ ไม่พบชื่อนี้ในรายชื่อชุด "{sheetName}" — ตรวจชุดข้อมูล หรือค้นหาด้านล่างแล้วกดรายงานตัวเอง</div>
              )}
              {lastMatches.map(r => (
                <div key={r.id} style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 6 }}>
                  <span>รหัสสอบ <strong className="mono" style={{ fontSize: 18 }}>{r.code}</strong> · {r.name}</span>
                  {r.checkin
                    ? <span className="chip" style={{ background: "var(--success-soft)", color: "var(--success)" }}>✓ รายงานตัวแล้ว {govTime(r.checkin)}</span>
                    : <button className="btn btn-primary" onClick={() => setCheckin(r.id, true, "card")}>✓ ยืนยันรายงานตัว</button>}
                </div>
              ))}
              {lastMatches.length > 1 && <div style={{ fontSize: 12, color: "var(--warn)", marginTop: 6 }}>⚠️ ชื่อซ้ำกัน {lastMatches.length} คน — ตรวจรหัสสอบให้ถูกคน</div>}
              <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 8 }}>กรรมการเทียบหน้าผู้สอบกับรูปในบัตรก่อนยืนยัน · รูปไม่ถูกบันทึกเก็บไว้</div>
            </div>
          </div>
        )}
      </Card>

      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", padding: 12, alignItems: "center" }}>
          <button className="btn btn-primary" onClick={onImport}><i className="fa-solid fa-file-import" /> นำเข้ารายชื่อผู้เข้าสอบ</button>
          <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder="ค้นหารหัสสอบ / ชื่อ" value={search} onChange={e => setSearch(e.target.value)} />
          {[["all", "ทั้งหมด"], ["in", "มาแล้ว"], ["out", "ยังไม่มา"]].map(([k, l]) => (
            <button key={k} className={`btn btn-sm ${filter === k ? "btn-primary" : "btn-ghost"}`} onClick={() => setFilter(k)}>{l}</button>
          ))}
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ background: "var(--surface)" }}>
                <th style={{ ...govTh, width: 110 }}>รหัสสอบ</th>
                <th style={{ ...govTh, textAlign: "left" }}>ชื่อ-นามสกุล</th>
                <th style={{ ...govTh, width: 190 }}>สถานะ</th>
                <th style={{ ...govTh, width: 130 }}></th>
              </tr>
            </thead>
            <tbody>
              {list.map(r => (
                <tr key={r.id} style={{ borderBottom: "1px solid var(--border)", background: r.checkin ? "var(--success-soft)" : undefined }}>
                  <td style={{ padding: 8, textAlign: "center" }} className="mono">{r.code}</td>
                  <td style={{ padding: 8 }}>{r.name}</td>
                  <td style={{ padding: 8, textAlign: "center", fontSize: 13 }}>
                    {r.checkin ? <span style={{ color: "var(--success)", fontWeight: 600 }}>✓ มาแล้ว {govTime(r.checkin)} {r.checkin_via === "card" ? "💳" : "✍️"}</span>
                      : <span style={{ color: "var(--text-mute)" }}>ยังไม่มา</span>}
                  </td>
                  <td style={{ padding: 8, textAlign: "center" }}>
                    {r.checkin
                      ? <button className="btn btn-ghost btn-sm" onClick={() => confirm(`ยกเลิกการรายงานตัวของ ${r.code} ${r.name}?`) && setCheckin(r.id, false)}>ยกเลิก</button>
                      : <button className="btn btn-ghost btn-sm" onClick={() => setCheckin(r.id, true, "manual")}>✍️ รายงานตัว</button>}
                  </td>
                </tr>
              ))}
              {!list.length && <tr><td colSpan={4} style={{ padding: 24, textAlign: "center", color: "var(--text-dim)" }}>
                {people.length ? "ไม่มีรายชื่อที่ตรงกับการค้นหา" : (
                  <>
                    <div style={{ marginBottom: 10 }}>ยังไม่มีรายชื่อผู้เข้าสอบในชุดนี้</div>
                    <button className="btn btn-primary btn-sm" onClick={onImport}><i className="fa-solid fa-paste" /> วางรายชื่อจาก Excel</button>{" "}
                    <button className="btn btn-ghost btn-sm" onClick={onImportFile}><i className="fa-solid fa-upload" /> เลือกไฟล์ .csv</button>
                  </>
                )}
              </td></tr>}
            </tbody>
          </table>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", padding: 12 }}>
          <button className="btn btn-accent btn-sm" onClick={exportCSV}><i className="fa-solid fa-file-excel" /> ส่งออกรายชื่อมา/ขาดสอบ</button>
          <button className="btn btn-ghost btn-sm" onClick={() => onPrint("signin")}><i className="fa-solid fa-print" /> พิมพ์บัญชีลงลายมือชื่อ</button>
          <button className="btn btn-ghost btn-sm" onClick={() => onPrint("notice")}><i className="fa-solid fa-print" /> พิมพ์ประกาศแจ้งผู้เข้าสอบ (ติดหน้าจุดรายงานตัว)</button>
          <button className="btn btn-ghost btn-sm" style={{ color: "var(--danger)", marginLeft: "auto" }} onClick={clearAll}><i className="fa-solid fa-eraser" /> ล้างการรายงานตัว</button>
        </div>
      </Card>
      <p style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 12, lineHeight: 1.7 }}>
        💳 = รายงานตัวด้วยบัตรประชาชน · ✍️ = กรรมการกดรายงานตัวให้ (ไม่มีบัตร/อ่านบัตรไม่ได้) · จับคู่ด้วยชื่อ-นามสกุล (ไม่สนคำนำหน้า/ช่องว่าง) ·
        ระบบไม่อ่านเลขบัตรประชาชน · เตรียมรายชื่อก่อนวันสอบด้วย "วางจาก Excel" (รหัสสอบ + ชื่อ ยังไม่ต้องมีคะแนน)
      </p>
    </>
  );
}

function GovCheckinNoticeSheet({ sheetName }) {
  const n = GOV_CHECKIN_NOTICE;
  const items = [
    ["1. วัตถุประสงค์", n.purpose],
    ["2. ข้อมูลที่อ่านจากบัตร", IDCARD_DATA_READ],
    ["3. การจัดเก็บ", n.keep],
    ["4. ผู้ควบคุมข้อมูลส่วนบุคคล", IDCARD_CONTROLLER],
    ["5. สิทธิของเจ้าของข้อมูล", "ท่านมีสิทธิขอทราบ ขอแก้ไข หรือขอให้ลบข้อมูลของท่าน ได้ที่กรรมการดำเนินการสอบ"],
    ["6. ทางเลือก", "หากไม่ประสงค์ให้อ่านบัตรด้วยเครื่อง โปรดแจ้งกรรมการ — กรรมการจะตรวจบัตรด้วยสายตาและบันทึกการรายงานตัวให้แทน"],
  ];
  return (
    <div style={{ fontFamily: "'IBM Plex Sans Thai', sans-serif", color: "#000", padding: "15mm 18mm" }}>
      <h1 style={{ textAlign: "center", margin: 0, fontSize: "22pt" }}>ประกาศ</h1>
      <h2 style={{ textAlign: "center", margin: "2mm 0", fontSize: "16pt" }}>การใช้เครื่องอ่านบัตรประจำตัวประชาชนเพื่อรายงานตัวเข้าสอบ</h2>
      <div style={{ textAlign: "center", fontSize: "13pt", marginBottom: "8mm" }}>{sheetName} · {IDCARD_CONTROLLER}</div>
      <p style={{ fontSize: "13pt", lineHeight: 1.7, textIndent: "12mm", margin: "0 0 6mm" }}>
        เพื่อให้เป็นไปตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 คณะกรรมการดำเนินการสอบขอแจ้งให้ผู้เข้าสอบทราบถึงการใช้ข้อมูลจากบัตรประจำตัวประชาชน ดังนี้
      </p>
      {items.map(([k, v]) => (
        <div key={k} style={{ fontSize: "13pt", lineHeight: 1.7, marginBottom: "4mm" }}>
          <strong>{k}</strong>
          <div style={{ paddingLeft: "8mm" }}>{v}</div>
        </div>
      ))}
      <p style={{ fontSize: "13pt", lineHeight: 1.7, marginTop: "6mm" }}>
        การยื่นบัตรประจำตัวประชาชนให้กรรมการอ่านด้วยเครื่อง ถือว่าท่านได้รับทราบประกาศนี้แล้ว
      </p>
      <div style={{ marginTop: "18mm", marginLeft: "50%", textAlign: "center", fontSize: "13pt", lineHeight: 1.9 }}>
        คณะกรรมการดำเนินการสอบ<br />วันที่ ........................................
      </div>
    </div>
  );
}

function GovSigninSheet({ rows, sheetName }) {
  const list = rows.filter(r => r.code || r.name).sort(govCodeSort);
  const c = { border: "0.3mm solid #000", padding: "0 3mm", height: "9mm" };
  return (
    <div style={{ fontFamily: "'IBM Plex Sans Thai', sans-serif", color: "#000", padding: "10mm" }}>
      <h2 style={{ textAlign: "center", margin: "0 0 4px", fontSize: "16pt" }}>บัญชีลงลายมือชื่อผู้เข้าสอบ</h2>
      <div style={{ textAlign: "center", fontSize: "12pt" }}>{sheetName}</div>
      <div style={{ textAlign: "center", margin: "2mm 0 6mm", fontSize: "11pt" }}>วันที่สอบ ........................................ ห้องสอบ ....................</div>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "11pt" }}>
        <thead>
          <tr>{["ที่", "รหัสสอบ", "ชื่อ-นามสกุล", "ลายมือชื่อ", "หมายเหตุ"].map(h => <th key={h} style={{ ...c, textAlign: "center" }}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {list.map((r, i) => (
            <tr key={r.id} style={{ pageBreakInside: "avoid" }}>
              <td style={{ ...c, textAlign: "center", width: "10mm" }}>{i + 1}</td>
              <td style={{ ...c, textAlign: "center", width: "25mm" }}>{r.code}</td>
              <td style={c}>{r.name}</td>
              <td style={{ ...c, width: "45mm" }}></td>
              <td style={{ ...c, width: "28mm", textAlign: "center", fontSize: "9pt" }}>{r.checkin ? `มา ${govTime(r.checkin)}` : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ marginTop: "10mm", display: "flex", justifyContent: "space-around", fontSize: "11pt" }}>
        <div>ลงชื่อ ..................................... กรรมการคุมสอบ</div>
        <div>ลงชื่อ ..................................... กรรมการคุมสอบ</div>
      </div>
    </div>
  );
}
