/* طريق التسليم الموحّد: كل رسالة تذهب إلى صاحبها بقناته كما قرّرتها القاعدة
   (private.member_route): تيليغرام برقم محادثته، أو إشعارات التطبيق على أجهزة حسابه.
   لكل نوع نصّان: رسالة تيليغرام الكاملة بأزرارها، وإشعار قصير. */
import { inboxLink } from "./links.ts";
import { type PushMessage, pushToUser } from "./push.ts";
import { rpc } from "./supabase.ts";
import type { Delivery } from "./telegram.ts";

export type Route = { channel?: string | null; chatId?: number | null; userId?: string | null };
/* permanent: لا فائدة من الإعادة (حظر البوت، أو لا جهاز مفعّل)، فيُغلق التسليم. */
export type Outcome = { ok: boolean; permanent: boolean; error?: string };

/* نسخة الإشعار في صفحة الإشعارات لصاحب الحساب (أيًّا كانت قناته)، بنصّه الكامل. key: إشعار واحد
   غير مقروء لكل مفتاح (التذكير الجديد يحلّ محل القديم، والإعادة لا تكرّر). */
export type Inbox = { kind: string; code: string; title?: string; body?: string; key?: string };

export async function deliver(route: Route, telegram: (chat: number) => Promise<Delivery>,
  push: PushMessage, topic = "", inbox?: Inbox): Promise<Outcome> {
  /* إشعار التطبيق يفتح صفحة الإشعارات على نسخته، لا الختمة مباشرة. */
  if (route.userId && inbox) {
    const id = await rpc("inbox_add", {
      p_uid: route.userId, p_kind: inbox.kind, p_code: inbox.code,
      p_title: inbox.title ?? push.title, p_body: inbox.body ?? push.body, p_key: inbox.key ?? null,
    }).catch(() => null);
    if (typeof id === "string") push = { ...push, url: inboxLink(id) };
  }
  if (route.channel === "push") {
    if (!route.userId) return { ok: false, permanent: true };
    const r = await pushToUser(route.userId, push, { topic });
    return { ok: r.delivered > 0, permanent: r.targets === 0 };
  }
  if (!route.chatId) return { ok: false, permanent: true };
  let r: Delivery;
  try { r = await telegram(route.chatId); }
  catch { r = { ok: false, blocked: false, error: "network failure" }; }
  if (r.blocked) await rpc("unlink_by_chat", { p_chat: route.chatId }).catch(() => null);
  return { ok: r.ok, permanent: r.blocked, error: r.error };
}

/* موضوع الإشعار للختمة: إشعار أحدث منها يحلّ محل الأقدم الذي لم يصل بعد. */
export const khatmahTopic = (code: string) => `khatmah-${String(code).toUpperCase().replace(/[^A-Z0-9]/g, "")}`;
