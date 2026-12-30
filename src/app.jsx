/* ===== Main App ===== */
function App() {
  const [page, setPage] = React.useState("home");
  const [toast, setToast] = React.useState(null);
  const [loginOpen, setLoginOpen] = React.useState(false);
  const [pwOpen, setPwOpen] = React.useState(false);
  const [sidebarOpen, setSidebarOpen] = React.useState(false); // เมนูบนมือถือ
  const pendingAction = React.useRef(null);

  // โหลดปีการศึกษาปัจจุบันเข้า cache ตั้งแต่เปิดแอป
  React.useEffect(() => { DB.loadCurrentYear(); }, []);

  const showToast = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), type === "error" ? 10000 : 3500); // error ค้างนานขึ้นให้อ่าน/ถ่ายภาพทัน
  };

  const auth = useStaff(showToast);
  const { staff } = auth;

  const navigate = (p) => {
    auth.recheck();
    setPage(p);
    window.scrollTo(0, 0);
  };

  // ปุ่มที่ต้องล็อกอิน — ถ้ายังไม่ล็อกอินจะเปิดหน้าต่างล็อกอินก่อน
  const requireAdmin = (action) => {
    if (staff) { action(); }
    else { pendingAction.current = action; setLoginOpen(true); }
  };

  const handleLoginSuccess = (who) => {
    auth.signedIn(who);
    setLoginOpen(false);
    showToast(`ยินดีต้อนรับ ${who.full_name}`, "success");
    if (pendingAction.current) { pendingAction.current(); pendingAction.current = null; }
  };

  const handleLogout = async () => {
    await auth.signOut();
    showToast("ออกจากระบบแล้ว", "info");
  };

  const pageContent = () => {
    switch (page) {
      case "home":
        return <ScreenHome onNavigate={navigate} staff={staff} />;
      case "register-student":
        return <ScreenRegisterStudent onNavigate={navigate} showToast={showToast} />;
      case "students":
        return <ScreenStudents onNavigate={navigate} showToast={showToast} isSuper={staffCan(staff, "super")} requireAdmin={requireAdmin} />;
      case "register-subject":
        return <ScreenRegisterSubject showToast={showToast} />;
      case "attendance":
        return <ScreenAttendance showToast={showToast} lockRoom={staff.role === "monitor" ? staff.room : ""} />;
      case "reports":
        return <ScreenReports showToast={showToast} />;
      case "random":
        return <ScreenRandom showToast={showToast} />;
      case "exam":
        return <ScreenExam showToast={showToast} />;
      case "exam-results":
        return <ScreenExamResults showToast={showToast} />;
      case "exam-manage":
        return <ScreenExamManage showToast={showToast} />;
      case "omr":
        return <ScreenOmr showToast={showToast} />;
      case "gov-rank":
        return <ScreenGovRank showToast={showToast} />;
      case "users":
        return <ScreenUsers staff={staff} showToast={showToast} />;
      default:
        return <ScreenHome onNavigate={navigate} staff={staff} />;
    }
  };
  // key = เปลี่ยนคนล็อกอินแล้วโหลดหน้าใหม่ ไม่ค้างข้อมูลของคนก่อน (ยกเว้นหน้าที่เปิดได้ทุกคน เช่น กำลังสอบ)
  const renderPage = () => PAGE_PERMS[page] ? (
    <PageGate key={staff ? staff.user_id || "legacy" : "guest"} perm={PAGE_PERMS[page]} staff={staff} loading={auth.loading}
      onLoginClick={() => setLoginOpen(true)}>
      {staffCan(staff, PAGE_PERMS[page]) && pageContent()}
    </PageGate>
  ) : pageContent();

  return (
    <React.Fragment>
      <div className="app-shell">
        <Sidebar
          currentPage={page}
          onNavigate={navigate}
          staff={staff}
          onChangePassword={() => setPwOpen(true)}
          onLoginClick={() => setLoginOpen(true)}
          onLogout={handleLogout}
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
        />
        <main className="main">
          <MobileBar onMenu={() => setSidebarOpen(true)} />
          <ExamQueueBanner />
          {renderPage()}
        </main>
      </div>
      <LoginModal
        open={loginOpen}
        onClose={() => { setLoginOpen(false); pendingAction.current = null; }}
        onSuccess={handleLoginSuccess}
        showToast={showToast}
      />
      <ChangePasswordModal open={pwOpen} onClose={() => setPwOpen(false)} showToast={showToast} />
      {toast && <Toast message={toast.message} type={toast.type} />}
    </React.Fragment>
  );
}

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(<App />);
