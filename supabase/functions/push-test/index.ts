/* إشعار تجريبي إلى الجهاز الذي ضُغط منه «أرسل إشعارًا تجريبيًا لهذا الجهاز» في «حسابي»
   (endpoint اشتراكه في الطلب، ولا يُرسل إلا إلى أجهزة صاحب الجلسة).
   يتحقق من جلسته (رمز Supabase في Authorization) كما تفعل account-delete. */
import { SB_KEY, SB_URL } from "../_shared/config.ts";
import { pushReady, pushToUser } from "../_shared/push.ts";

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
  if (!pushReady()) return json({ ok: false, error: "unavailable" }, 503);
  const auth = req.headers.get("authorization") ?? "";
  if (!/^Bearer \S+$/.test(auth)) return json({ ok: false }, 401);
  const me = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_KEY, Authorization: auth } });
  if (!me.ok) return json({ ok: false }, 401);
  const { id } = await me.json();
  if (!id) return json({ ok: false }, 401);
  const { endpoint } = await req.json().catch(() => ({})) as { endpoint?: string };
  if (typeof endpoint !== "string" || !endpoint.startsWith("https://")) return json({ ok: false }, 400);
  const { delivered } = await pushToUser(id, {
    title: "زاد الخير",
    body: "هكذا تصلك تذكيرات الختمات على هذا الجهاز.",
    url: "/",
    tag: "test",
  }, { ttl: 600, endpoint });
  return json({ ok: delivered > 0, delivered });
});
