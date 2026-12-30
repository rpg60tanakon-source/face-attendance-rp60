// Edge Function "staff-admin": เพิ่ม/แก้ผู้ใช้ และตั้งรหัสผ่านใหม่ — เรียกได้เฉพาะผู้ดูแลสูงสุดที่ล็อกอินอยู่
// วางโค้ดนี้ใน Supabase → Edge Functions → ชื่อ staff-admin · ปิด "Verify JWT" (ฟังก์ชันตรวจสิทธิ์เองด้านล่าง)
import { createClient } from "npm:@supabase/supabase-js@2";

const DOMAIN = "rp60.invalid"; // อีเมลภายใน ไม่มีการส่งเมลจริง
const PERMS = ["attendance", "students", "exams", "results", "gov"];
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
class Bad extends Error {}

// ตรวจข้อมูลที่ส่งมา คืนเฉพาะช่องที่อนุญาต
function profile(b: any) {
  const full_name = String(b.full_name ?? "").trim();
  const role = String(b.role ?? "");
  const room = String(b.room ?? "").trim();
  if (!full_name || full_name.length > 100) throw new Bad("กรุณากรอกชื่อ-นามสกุล");
  if (!["super", "teacher", "monitor"].includes(role)) throw new Bad("ระดับผู้ใช้ไม่ถูกต้อง");
  if (role === "monitor" && !room) throw new Bad("กรุณาเลือกห้องของหัวหน้าห้อง");
  const perms = role === "teacher" && Array.isArray(b.perms) ? PERMS.filter((p) => b.perms.includes(p)) : [];
  return { full_name, role, perms, room: role === "monitor" ? room : null };
}
function newPassword(v: unknown) {
  const p = String(v ?? "");
  if (p.length < 8 || p.length > 64) throw new Bad("รหัสผ่านต้องยาว 8–64 ตัวอักษร");
  return p;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    // ใครเรียก: ต้องเป็นผู้ดูแลสูงสุดที่ยังใช้งานอยู่
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: who } = await admin.auth.getUser(token);
    if (!who?.user) return reply({ error: "กรุณาล็อกอินใหม่" }, 401);
    const { data: me } = await admin.from("staff").select("role, active").eq("user_id", who.user.id).maybeSingle();
    if (!me || !me.active || me.role !== "super") return reply({ error: "เฉพาะผู้ดูแลสูงสุดเท่านั้น" }, 403);

    const b = await req.json().catch(() => ({}));

    if (b.action === "create") {
      const username = String(b.username ?? "").trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(username)) throw new Bad("ชื่อผู้ใช้ต้องเป็นภาษาอังกฤษหรือตัวเลข 3–30 ตัว");
      const p = profile(b), password = newPassword(b.password);
      const { data: dup } = await admin.from("staff").select("user_id").eq("username", username).maybeSingle();
      if (dup) throw new Bad("ชื่อผู้ใช้นี้มีอยู่แล้ว");
      const { data, error } = await admin.auth.admin.createUser({
        email: `${username}@${DOMAIN}`, password, email_confirm: true,
      });
      if (error) throw new Bad(error.code === "email_exists" ? "ชื่อผู้ใช้นี้มีอยู่แล้ว" : "สร้างบัญชีไม่สำเร็จ: " + error.message);
      const { error: e2 } = await admin.from("staff").insert({ user_id: data.user.id, username, ...p });
      if (e2) { await admin.auth.admin.deleteUser(data.user.id); throw e2; } // ไม่ทิ้งบัญชีครึ่งๆ กลางๆ
      return reply({ ok: true, user_id: data.user.id });
    }

    const id = String(b.user_id ?? "");
    const { data: target } = await admin.from("staff").select("user_id").eq("user_id", id).maybeSingle();
    if (!target) throw new Bad("ไม่พบผู้ใช้นี้");

    if (b.action === "update") {
      const { error } = await admin.from("staff").update({ ...profile(b), active: b.active !== false }).eq("user_id", id);
      if (error) throw error;
      return reply({ ok: true });
    }
    if (b.action === "password") {
      const { error } = await admin.auth.admin.updateUserById(id, { password: newPassword(b.password) });
      if (error) throw new Bad("ตั้งรหัสผ่านไม่สำเร็จ: " + error.message);
      return reply({ ok: true });
    }
    throw new Bad("คำสั่งไม่ถูกต้อง");
  } catch (e) {
    const msg = (e as Error)?.message ?? String(e);
    if (msg.includes("LAST_SUPER")) return reply({ error: "ต้องมีผู้ดูแลสูงสุดที่ใช้งานได้อย่างน้อย 1 คน" }, 400);
    if (e instanceof Bad) return reply({ error: msg }, 400);
    console.error(e);
    return reply({ error: "ระบบผิดพลาด ลองใหม่อีกครั้ง" }, 500);
  }
});
