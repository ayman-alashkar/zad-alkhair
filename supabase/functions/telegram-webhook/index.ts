/* ============================================================
   telegram-webhook — تستقبل ما يرسله المستخدمون للبوت
   الدخول إلى الحساب، ورسائل الختمة، وضبط وصف البوت
   ============================================================ */

import { codeFromUrl, navRows, readerLink, type TelegramButton } from "../_shared/links.ts";
import { loginToken, rpc } from "../_shared/supabase.ts";
import { sendMessage, telegram } from "../_shared/telegram.ts";
import { ar, esc } from "../_shared/text.ts";

const HOOK_SECRET = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") ?? "";

/* إرسال رسالة. إن أُعطي رابط مصحف أُضيف زرّا «افتح زاد الخير» (على ختمة الرابط) و«افتح المصحف». */
async function send(chat: number, text: string, url?: string) {
  const rows = url ? navRows(codeFromUrl(url), await loginToken(chat)) : undefined;
  return sendMessage(chat, text, rows);
}

type TelegramMessage = {
  chat?: { id?: number };
  message_id?: number;
  text?: string;
};

type TelegramUpdate = {
  callback_query?: {
    id: string;
    data?: string;
    from?: { first_name?: string; last_name?: string; username?: string };
    message?: TelegramMessage;
  };
  message?: TelegramMessage;
  edited_message?: TelegramMessage;
};

type SharePublication = {
  code?: string;
  title?: string;
  text?: string;
  authorChat?: number;
  rest?: number;
  chats?: Array<{ chatId: number }>;
};

async function sendKb(chat: number, text: string, rows: TelegramButton[][]) {
  await sendMessage(chat, text, rows);
}

async function stripKb(chat: number, msgId: number) {
  await telegram("editMessageReplyMarkup", { chat_id: chat, message_id: msgId,
    reply_markup: { inline_keyboard: [] } }).catch(() => {});
}

async function answerCb(id: string, text?: string) {
  await telegram("answerCallbackQuery", { callback_query_id: id, text }).catch(() => {});
}

const ASK_WRITE = `إذًا اكتبها هنا، وسأنقلها إلى الجميع.\n\nلن تتم مشاركة اسمك أو هويتك، فلا تخشَ حظًّا للأنا فيما تكتب، لكن احرص على تحرّي الصحة والدقة والإخلاص فيما تريد إيصاله.`;
const NO_TEXT = `أستطيع نقل النصّ المكتوب فقط. اكتب ما تريد قوله في رسالة نصّية، وسأنقلها.`;
const SHARE_LIMIT = 1500;
const TOO_LONG = `رسالتك طويلة قليلًا. اختصرها في نحو ألف وخمسمئة حرف ليقرأها المشاركون، وأعد إرسالها.`;
const EXPIRED = `نأسف لذلك، لكن نفد الوقت المخصص لمشاركة ما أحببت.`;
const REJECTED = `راجع المشرف ما كتبتَ ورأى تأجيل نشره. جزاك الله خيرًا على مبادرتك الطيبة.`;
const SENT_ORG = `وصلت رسالتك إلى مشرف الختمة، وسيصلك تأكيد نشرها بمجرد موافقته عليها.`;

const shareText = (title: string, body: string) =>
  `🕌 <b>زاد الخير</b>\n\n<b>مشاركة من أحد القراء في ختمة ${esc(title)}</b>\n\n<b>نصّ المشاركة:</b>\n${esc(body)}\n\nــــــ\nملاحظة: ما كُتب هنا هو من أحد المشاركين في الختمة، وليس من إعداد التطبيق.`;

const outro = (rest: number) => rest > 0
  ? `\n\nفضلًا، عد إلى الموقع لتفقّد أجزائك المتبقية، نلقاك على خير بإذن الله.`
  : `\n\nفضلًا، عد إلى الموقع لاختيار جزء جديد لقراءته في هذه الختمة، أو انتظر الختمة القادمة، نلقاك على خير بإذن الله.`;

const OKAY = `حسنًا، هذا مفهوم.`;

/* «ادخل عبر تيليغرام»: يصل المستخدم بـ /start login_<رمز> من متصفح لا يعرفه الموقع.
   لا يُدخَل بمجرد فتح الرابط: يُعرض عليه الاسم وزر تأكيد صريح، حتى لا يُستدرج أحد
   إلى إدخال غيره بالضغط على رابط أُرسل إليه. */
const LOGIN_EXPIRED = `🕌 <b>زاد الخير</b>\n\nانتهت صلاحية طلب الدخول. ارجع إلى التطبيق واضغط «ادخل عبر تيليغرام» من جديد.`;
const LOGIN_NONE = `🕌 <b>زاد الخير</b>\n\nحساب تيليغرام هذا غير مربوط بأي اسم في ختمات زاد الخير، فلا يمكن الدخول به.\n\nإن كنت جديدًا في الختمة، فارجع إلى التطبيق وادخل باسمك.`;

async function askLogin(chat: number, nonce: string) {
  let r: { ok?: boolean; why?: string; name?: string; title?: string; wanted?: string | null; inKhatmah?: boolean } | null = null;
  try { r = await rpc("confirm_tg_login", { p_nonce: nonce, p_chat: chat, p_confirm: false }); } catch { /**/ }
  if (!r?.ok) {
    await send(chat, r?.why === "none" ? LOGIN_NONE : LOGIN_EXPIRED);
    return;
  }
  /* طُلب الدخول باسم غير مربوط بهذا الحساب: يُقال ذلك صراحة، فالدخول يكون باسم
     صاحب الحساب لا بالاسم المطلوب. */
  if (r.wanted) {
    await sendKb(chat,
`🕌 <b>زاد الخير</b>\n\nطُلب الدخول باسم «${esc(r.wanted)}»، لكن حساب تيليغرام هذا مربوط باسم «${esc(r.name)}»، فلا يمكن الدخول باسم «${esc(r.wanted)}» به.\n\nإن أردت الدخول باسمك «${esc(r.name)}» إلى ختمة «${esc(r.title)}» فاضغط الزر، وإلا فتجاهل هذه الرسالة.`,
      [[{ text: `ادخل باسم «${r.name}»`, callback_data: `lg:${nonce}` }]]);
    return;
  }
  const other = r.inKhatmah ? "" :
    `\n\nتنبيه: حسابك ليس مربوطًا بالختمة التي فتحتها، فستدخل إلى ختماتك الأخرى فقط.`;
  await sendKb(chat,
`🕌 <b>زاد الخير</b>\n\nوصل طلب للدخول إلى زاد الخير باسم «${esc(r.name)}» من متصفح آخر.${other}\n\nإن كنت أنت من طلب ذلك الآن فاضغط الزر، وإلا فتجاهل هذه الرسالة.`,
    [[{ text: "نعم، أدخلني", callback_data: `lg:${nonce}` }]]);
}

/* «حسابي ← ادخل عبر تيليغرام»: يصل المستخدم بـ /start acct_<رمز>. كدخول الختمات، لا
   يُدخَل إلا بزر تأكيد صريح. ومن ليس في أي ختمة يدخل أيضًا. */
async function askAccountLogin(chat: number, nonce: string) {
  let r: { ok?: boolean; name?: string | null } | null = null;
  try { r = await rpc("account_tg_confirm", { p_nonce: nonce, p_chat: chat, p_first: null, p_last: null, p_confirm: false }); } catch { /**/ }
  if (!r?.ok) { await send(chat, LOGIN_EXPIRED); return; }
  const who = r.name ? ` باسم «${esc(r.name)}»` : "";
  await sendKb(chat,
`🕌 <b>زاد الخير</b>\n\nوصل طلب للدخول إلى حسابك في زاد الخير${who} من متصفح.\n\nإن كنت أنت من طلب ذلك الآن فاضغط الزر، وإلا فتجاهل هذه الرسالة.`,
    [[{ text: "نعم، أدخلني", callback_data: `ac:${nonce}` }]]);
}

/* رابط عام يحمل رمز الختمة فقط كي تستخرج منه send وجهة زاد الخير. */
const linkTo = (code?: string) => readerLink(code);

async function endPolitely(chat: number, code?: string, rest?: number) {
  await send(chat, OKAY + outro(rest ?? 0), linkTo(code));
}

async function publish(r: SharePublication) {
  const link = linkTo(r.code);
  let sent = 0;
  for (const c of r.chats ?? []) {
    const s = await send(c.chatId, shareText(r.title ?? "", r.text ?? ""), link);
    if (s.ok && c.chatId !== r.authorChat) sent++;
    else if (s.blocked) { try { await rpc("unlink_by_chat", { p_chat: c.chatId }); } catch { /**/ } }
    await new Promise((res) => setTimeout(res, 60));
  }
  /* وفي صفحة الإشعارات لأعضاء الختمة بحساباتهم، أيًّا كانت قناتهم. */
  if (r.code) await rpc("inbox_share", { p_code: r.code, p_author_chat: r.authorChat ?? null, p_title: "خاطرة من أحد المشاركين", p_body: r.text ?? "" }).catch(() => null);
  if (r.authorChat) {
    await send(r.authorChat,
      `ما كتبتَ وصل إلى ${ar(sent)} من المشاركين. جزاك الله خيرًا.`
      + outro(r.rest ?? 0), link);
  }
  return sent;
}

const ok = () => new Response("ok", { status: 200 });

const WELCOME = `🕌 <b>زاد الخير</b>\n\nأهلًا بك.\n\nبهذا البوت تدخل إلى حسابك في زاد الخير، ويصلك عن طريقه، إن اخترت ذلك، تذكير وردك في الختمات الجماعية، ورسائل مشرفيها وأخبارها.\n\nللبدء: افتح زاد الخير، ثم من «المزيد» اختر «حسابي»، واضغط «ادخل عبر تيليغرام». وإن كان لك حساب فاربط تيليغرام به من «طرق الدخول».`;

/* وصف البوت في تيليغرام (قبل «ستارت»، وفي صفحته) محفوظ هنا مع بقية نصوصه: يُقارن بما في تيليغرام
   مرة عند أول طلب بعد كل تشغيل للدالة، ويُحدَّث إن اختلف. فلا يُضبط يدويًا من BotFather. */
export const BOT_DESCRIPTION = "بوت زاد الخير: الدخول إلى حسابك، وتذكير وردك في الختمات الجماعية، ورسائل مشرفيها وأخبارها.";
export const BOT_SHORT_DESCRIPTION = "الدخول إلى زاد الخير، وتذكير الختمات الجماعية.";
let profileSynced = false;
async function syncBotProfile() {
  const pairs: [string, string, string][] = [
    ["getMyDescription", "setMyDescription", BOT_DESCRIPTION],
    ["getMyShortDescription", "setMyShortDescription", BOT_SHORT_DESCRIPTION],
  ];
  for (const [get, set, text] of pairs) {
    const now = await telegram(get, {}).then((r) => r.json()).catch(() => null);
    const key = set === "setMyDescription" ? "description" : "short_description";
    if (now?.ok && now.result?.[key] !== text) await telegram(set, { [key]: text });
  }
}

Deno.serve(async (req) => {
  if (!HOOK_SECRET ||
      req.headers.get("x-telegram-bot-api-secret-token") !== HOOK_SECRET) {
    return new Response("forbidden", { status: 403 });
  }
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });

  if (!profileSynced) {
    profileSynced = true;
    const job = syncBotProfile().catch(() => { profileSynced = false; });
    (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime?.waitUntil(job);
  }

  let update: TelegramUpdate;
  try { update = await req.json(); } catch { return ok(); }

  const cb = update?.callback_query;
  if (cb) {
    const cChat = cb.message?.chat?.id;
    const cMsg  = cb.message?.message_id;
    const data: string = cb.data ?? "";
    await answerCb(cb.id);
    if (!cChat || !cMsg) return ok();
    await stripKb(cChat, cMsg);

    try {
      if (data.startsWith("lg:")) {
        const nonce = data.slice(3);
        let r: { ok?: boolean; name?: string } | null = null;
        try { r = await rpc("confirm_tg_login", { p_nonce: nonce, p_chat: cChat, p_confirm: true }); } catch { /**/ }
        await send(cChat, r?.ok
          ? `🕌 <b>زاد الخير</b>\n\nتم. ارجع إلى المتصفح الذي طلبت منه الدخول، وستجد نفسك في صفحة الختمات باسم «${esc(r.name)}».`
          : LOGIN_EXPIRED);
        return ok();
      }

      if (data.startsWith("ac:")) {
        let r: { ok?: boolean } | null = null;
        try {
          r = await rpc("account_tg_confirm", { p_nonce: data.slice(3), p_chat: cChat,
            p_first: cb.from?.first_name ?? null, p_last: cb.from?.last_name ?? null, p_confirm: true,
            p_username: cb.from?.username ?? null });
        } catch { /**/ }
        await send(cChat, r?.ok
          ? `🕌 <b>زاد الخير</b>\n\nتم. ارجع إلى المتصفح الذي طلبت منه الدخول لتكمل.`
          : LOGIN_EXPIRED);
        return ok();
      }

      if (data.startsWith("ask:")) {
        const [, kcode, juz] = data.split(":");
        const r = await rpc("share_open",
          { p_chat: cChat, p_code: kcode, p_juz: Number(juz) });
        if (r?.ok) {
          await sendKb(cChat, ASK_WRITE,
            [[{ text: "إلغاء", callback_data: "cancel" }]]);
        }
        return ok();
      }

      if (data.startsWith("not:")) {
        const kcode = data.slice(4);
        let st: { rest?: number } | null = null;
        try { st = await rpc("rest_in", { p_chat: cChat, p_code: kcode }); } catch { /**/ }
        await endPolitely(cChat, kcode, st?.rest ?? 0);
        return ok();
      }

      if (data === "send") {
        const r = await rpc("share_submit", { p_chat: cChat });
        if (!r?.ok) {
          if (r?.why === "expired") await send(cChat, EXPIRED);
          return ok();
        }
        if (r.mode === "publish") {
          await publish({ ...r, authorChat: cChat });
        } else {
          await send(cChat, SENT_ORG);
          await sendKb(r.orgChat,
`🕌 <b>زاد الخير</b>\n\n<b>مشاركة من أحد القراء في ختمة ${esc(r.title)}، تنتظر موافقتك للنشر</b>\n\n<b>نصّ المشاركة:</b>\n${esc(r.text)}`,
            [[{ text: "أوافق على نشرها", callback_data: `ok:${r.id}` }],
             [{ text: "لا أوافق",        callback_data: `no:${r.id}` }]]);
        }
        return ok();
      }

      if (data === "edit") {
        await rpc("share_clear", { p_chat: cChat, p_keep: true });
        await send(cChat, "اكتبها من جديد، وسأعرضها عليك قبل الإرسال.");
        return ok();
      }

      if (data === "cancel") {
        const c = await rpc("share_clear", { p_chat: cChat, p_keep: false });
        await endPolitely(cChat, c?.code, c?.rest ?? 0);
        return ok();
      }

      if (data.startsWith("ok:") || data.startsWith("no:")) {
        const approve = data.startsWith("ok:");
        const id = data.slice(3);
        const r = await rpc("share_decide",
          { p_id: id, p_chat: cChat, p_ok: approve });
        if (!r?.ok) return ok();
        if (r.mode === "publish") await publish(r);
        else if (r.authorChat) {
          await send(r.authorChat, REJECTED + outro(r.rest ?? 0), linkTo(r.code));
        }
        return ok();
      }
    } catch { /**/ }
    return ok();
  }

  const msg = update?.message ?? update?.edited_message;
  const chat = msg?.chat?.id;
  const text: string = (msg?.text ?? "").trim();
  if (!chat) return ok();

  if (msg && !text.startsWith("/")) {
    if (!text) {
      const w = await rpc("share_draft", { p_chat: chat, p_text: "" })
        .catch(() => null);
      if (w?.ok || w?.why === "none") { /**/ }
      if (w?.ok) { await send(chat, NO_TEXT); return ok(); }
      if (w?.why === "expired") { await send(chat, EXPIRED); return ok(); }
    } else {
      if (Array.from(text).length > SHARE_LIMIT) {
        const w = await rpc("share_draft", { p_chat: chat, p_text: "" })
          .catch(() => null);
        if (w?.ok) { await send(chat, TOO_LONG); return ok(); }
        if (w?.why === "expired") { await send(chat, EXPIRED); return ok(); }
      } else {
        const w = await rpc("share_draft", { p_chat: chat, p_text: text })
          .catch(() => null);
        if (w?.ok) {
          await sendKb(chat, `هذا ما سيصل للمشاركين:\n\n${esc(text)}`,
            [[{ text: "إرسال", callback_data: "send" },
              { text: "تعديل", callback_data: "edit" },
              { text: "إلغاء", callback_data: "cancel" }]]);
          return ok();
        }
        if (w?.why === "expired") { await send(chat, EXPIRED); return ok(); }
      }
    }
  }

  if (!text) return ok();

  if (text.startsWith("/start")) {
    const code = text.split(/\s+/)[1];
    if (!code) { await send(chat, WELCOME, readerLink()); return ok(); }
    if (/^login_[0-9a-f]{32}$/.test(code)) { await askLogin(chat, code.slice(6)); return ok(); }
    if (/^acct_[0-9a-f]{32}$/.test(code)) { await askAccountLogin(chat, code.slice(5)); return ok(); }

    try {
      const r = await rpc("link_telegram", { p_code: code, p_chat: chat });
      if (r?.ok) {
        const link = linkTo(r.code);
        await send(chat, r.again
? `🕌 <b>زاد الخير</b>\n\nلقد فعّلت تذكيرك مسبقًا يا ${esc(r.name)}، وهو يعمل الآن، فلا حاجة لإعادة التفعيل.`
: `🕌 <b>زاد الخير</b>\n\nتم التفعيل يا ${esc(r.name)}. سيصلك التذكير هنا يوميًا ما دام لك جزء لم تُتمّه.${
  r.moved ? `\n\nونُقل التذكير من «${esc(r.moved)}» إليك، فلكل حساب تلغرام اسم واحد في الختمة.` : ""
}`, link);
      } else {
        let st: { linked?: boolean; name?: string; code?: string } | null = null;
        try { st = await rpc("chat_linked", { p_chat: chat }); } catch { /**/ }
        if (st?.linked) {
          await send(chat,
`🕌 <b>زاد الخير</b>\n\nلقد فعّلت تذكيرك مسبقًا يا ${esc(st.name)}، وهو يعمل الآن، فلا حاجة لإعادة التفعيل.`, linkTo(st.code));
        } else {
          await send(chat,
`انتهت صلاحية هذا الرابط أو استُخدم من قبل.\n\nارجع إلى زاد الخير وابدأ من جديد.`, readerLink());
        }
      }
    } catch {
      await send(chat, "تعذّر التفعيل الآن، حاول بعد قليل.");
    }
    return ok();
  }

  if (text === "/stop" || text === "إيقاف") {
    await send(chat,
`🕌 <b>زاد الخير</b>\n\nيصلك التذكير هنا لأنك اخترت تيليغرام. لتغيير ذلك افتح زاد الخير، ثم من «المزيد» اختر «حسابي»، واختر «إشعارات التطبيق» في «التذكيرات».`, readerLink());
    return ok();
  }

  await send(chat,
`أنا بوت التذكير فقط، ولا أفهم الأوامر.\n\nالحجز والمتابعة تكون من التطبيق.`, readerLink());
  return ok();
});
