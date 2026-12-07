/* ============================================================
   send-message — رسالة من المنظّم إلى مشارك أو إلى الجميع.
   قاعدة البيانات تتحقق من رمز المنظّم ومن جهازه، ولا تُخرج
   معرّفات محادثات تلغرام إلى المتصفح.
   ============================================================ */

import { CORS } from "../_shared/config.ts";
import { deliver, khatmahTopic } from "../_shared/deliver.ts";
import { appLink, navRows } from "../_shared/links.ts";
import { sessionUser } from "../_shared/session.ts";
import { loginToken, rpc } from "../_shared/supabase.ts";
import { eachConcurrently, pause, SEND_LANES, sendMessage } from "../_shared/telegram.ts";
import { esc } from "../_shared/text.ts";

/* رسالة بزرّي «افتح زاد الخير» (على الختمة) و«افتح المصحف» */
async function send(chat: number, text: string, code: string) {
  return sendMessage(chat, text, navRows(code, await loginToken(chat)));
}

const LIMIT = 3800;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") {
    return Response.json({ ok: false, error: "Method not allowed" },
      { status: 405, headers: CORS });
  }

  let body: {
    code?: string;
    orgCode?: string;
    device?: string;
    to?: string;
    text?: string;
  };
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const message = (body.text ?? "").trim();
  /* صاحب الحساب المالك (الجلسة)، أو المشرف القديم برمزه وجهازه. */
  const legacy = !!body.orgCode;
  if (!body.code || !message || (legacy && !body.device)) {
    return Response.json({ ok: false, error: "بيانات ناقصة" },
      { status: 400, headers: CORS });
  }
  const uid = legacy ? null : await sessionUser(req);
  if (!legacy && !uid) {
    return Response.json({ ok: false, error: "not_signed_in" },
      { status: 401, headers: CORS });
  }

  let target;
  try {
    target = uid
      ? await rpc("khatmah_message_targets", { p_uid: uid, p_code: body.code, p_to: body.to ?? null })
      : body.to
      ? await rpc("chat_of", {
        p_code: body.code,
        p_org_code: body.orgCode,
        p_id: body.to,
        p_device: body.device,
      })
      : await rpc("chats_all", {
        p_code: body.code,
        p_org_code: body.orgCode,
        p_device: body.device,
      });
  } catch {
    return Response.json({ ok: false, error: "تعذّر الاتصال" },
      { status: 503, headers: CORS });
  }
  if (!target?.ok) {
    return Response.json({ ok: false, error: target?.error ?? "غير مصرح" },
      { status: 403, headers: CORS });
  }

  const cut = message.length > LIMIT;
  const safeMessage = cut ? `${message.slice(0, LIMIT)}…` : message;
  const text = `🕌 <b>${esc(target.title)}</b>\n\n${esc(safeMessage)}`;

  let sent = 0;
  let blocked = 0;
  let failed = 0;
  /* كل مشارك يكلف نحو ثانية (رابط الدخول ثم تيليغرام)، والواجهة تنتظر الرد، فيُرسل
     إلى عدة مشاركين معًا بدل واحد بعد واحد. أربعة مسارات تبقى بعيدة عن حدود تيليغرام. */
  const code = body.code;
  const push = {
    title: String(target.title ?? "زاد الخير"),
    body: message.length > 240 ? `${message.slice(0, 240)}…` : message,
    url: appLink(code),
    tag: `message-${khatmahTopic(code)}`,
  };
  type Chat = { channel: string; chatId: number | null; userId: string | null };
  await eachConcurrently<Chat>(target.chats ?? [], SEND_LANES, async (chat) => {
    /* في صفحة الإشعارات الرسالة كاملة، لا مقطوعة كإشعار الهاتف. */
    const result = await deliver(chat, c => send(c, text, code), push, "", { kind: "message", code, body: safeMessage });
    if (result.ok) sent++;
    else if (result.permanent) blocked++;
    else failed++;
    await pause(60);
  });

  return Response.json({ ok: true, sent, blocked, failed, cut },
    { headers: CORS });
});
