/* حذف الحساب: يتحقق من جلسة صاحبه (رمز Supabase في Authorization)، ثم يحذف مستخدم Supabase
   Auth بمفتاح الخادم، فيُحذف معه ملفه وبياناته المزامنة (on delete cascade). في الختمات تتحرّر
   أجزاؤه التي لم يُتمّها، ويبقى ما أتمّه باسمه (اسمًا يديره المشرف). ويُرفض الحذف (409، owner)
   ما دام مشرفًا على ختمة. */
import { SB_KEY, SB_URL } from "../_shared/config.ts";
import { rpc } from "../_shared/supabase.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ ok: false }, 405);
  const auth = req.headers.get("authorization") ?? "";
  if (!/^Bearer \S+$/.test(auth)) return json({ ok: false }, 401);
  const me = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_KEY, Authorization: auth } });
  if (!me.ok) return json({ ok: false }, 401);
  const { id } = await me.json();
  if (!id) return json({ ok: false }, 401);
  const owned = await rpc("account_owned_khatmahs", { p_uid: id }).catch(() => null);
  if (!Array.isArray(owned)) return json({ ok: false }, 503);
  if (owned.length) return json({ ok: false, error: "owner", titles: owned }, 409);
  /* مشاركاته: تتحرّر أجزاؤه التي لم يُتمّها، ويبقى ما أتمّه باسمه. */
  if (await rpc("account_release_parts", { p_uid: id }).catch(() => null) === null) return json({ ok: false }, 503);
  const del = await fetch(`${SB_URL}/auth/v1/admin/users/${id}`, {
    method: "DELETE", headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` },
  });
  if (!del.ok) { console.error("delete user", del.status, await del.text()); return json({ ok: false }, 500); }
  return json({ ok: true });
});
