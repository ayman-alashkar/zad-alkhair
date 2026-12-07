/* ============================================================
   cancel-khatmah — إنهاء الختمة بأمر مالكها، وإبلاغ الأعضاء بقنواتهم.
   المالك صاحب الجلسة (رمز Supabase)، أو المشرف القديم برمزه وجهازه.
   ============================================================ */

import { CORS } from "../_shared/config.ts";
import { deliver } from "../_shared/deliver.ts";
import { appLink } from "../_shared/links.ts";
import { sessionUser } from "../_shared/session.ts";
import { rpc } from "../_shared/supabase.ts";
import { eachConcurrently, pause, SEND_LANES, sendMessage } from "../_shared/telegram.ts";
import { esc, inboxText } from "../_shared/text.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") {
    return Response.json({ ok: false, error: "Method not allowed" },
      { status: 405, headers: CORS });
  }

  let body: { code?: string; orgCode?: string; device?: string };
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const legacy = !!body.orgCode;
  if (!body.code || (legacy && !body.device)) {
    return Response.json({ ok: false, error: "بيانات ناقصة" },
      { status: 400, headers: CORS });
  }
  const uid = legacy ? null : await sessionUser(req);
  if (!legacy && !uid) {
    return Response.json({ ok: false, error: "not_signed_in" },
      { status: 401, headers: CORS });
  }

  let result;
  try {
    result = uid
      ? await rpc("khatmah_end", { p_uid: uid, p_code: body.code })
      : await rpc("delete_khatmah", {
        p_code: body.code,
        p_org_code: body.orgCode,
        p_device: body.device,
      });
  } catch {
    return Response.json({ ok: false, error: "تعذّر الاتصال" },
      { status: 503, headers: CORS });
  }
  if (!result?.ok) {
    return Response.json({ ok: false, error: result?.error ?? "غير مصرح" },
      { status: 403, headers: CORS });
  }

  const text = `🕌 <b>زاد الخير</b>

أُلغيت ختمة «${esc(result.title)}» من قِبَل مشرفها، ولن يصلك تذكير بعد اليوم.

جزاك الله خيرًا على ما قرأت، ولا يضيع عند الله شيء.`;
  const push = {
    title: "أُلغيت الختمة",
    body: `أُلغيت ختمة «${result.title ?? ""}» من قِبَل مشرفها، ولن يصلك تذكير بعد اليوم. جزاك الله خيرًا على ما قرأت.`,
    url: appLink(),
    tag: `ended-${String(body.code).toUpperCase()}`,
  };

  let notified = 0;
  let failed = 0;
  type Chat = { channel: string; chatId: number | null; userId: string | null };
  await eachConcurrently<Chat>(result.chats ?? [], SEND_LANES, async (chat) => {
    if ((await deliver(chat, c => sendMessage(c, text), push, "",
      { kind: "ended", code: String(body.code), body: inboxText(text), key: `ended:${String(body.code).toUpperCase()}` })).ok) notified++;
    else failed++;
    await pause(60);
  });

  return Response.json({ ok: true, notified, failed }, { headers: CORS });
});
