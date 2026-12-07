/* إشعارات التطبيق (Web Push) بتشفير الويب القياسي وحده، بلا مكتبة خارجية:
   - VAPID (RFC 8292): توقيع ES256 يثبت لخدمة الإشعارات أن الرسالة من زاد الخير.
   - aes128gcm (RFC 8291 وRFC 8188): الرسالة مشفّرة لجهاز المشترك وحده.
   المفاتيح من أسرار Supabase: VAPID_PUBLIC_KEY وVAPID_PRIVATE_KEY (بصيغة web-push، base64url)،
   وVAPID_SUBJECT بريد التواصل. إن لم تكن موجودة فالإشعارات معطّلة، ولا يتعطل شيء آخر. */
import { rpc } from "./supabase.ts";

export const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:support@zad-alkhair.net";

export const pushReady = () => !!(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY);

const enc = new TextEncoder();
/* بايتات على ArrayBuffer عادي، كما تطلب واجهة التشفير في أنواع Deno. */
type Bytes = Uint8Array<ArrayBuffer>;

export function b64urlDecode(s: string): Bytes {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
}
export function b64urlEncode(bytes: Bytes): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function concat(...parts: Bytes[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/* ── VAPID ── */
async function signingKey(publicKey: string, privateKey: string): Promise<CryptoKey> {
  const pub = b64urlDecode(publicKey);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error("VAPID public key must be an uncompressed P-256 point");
  const jwk = { kty: "EC", crv: "P-256", x: b64urlEncode(pub.slice(1, 33)), y: b64urlEncode(pub.slice(33, 65)), d: privateKey, ext: true };
  return await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
}

/* ترويسة Authorization لخدمة الإشعارات التي يتبع لها endpoint. */
export async function vapidHeader(endpoint: string, publicKey = VAPID_PUBLIC_KEY, privateKey = VAPID_PRIVATE_KEY,
  subject = VAPID_SUBJECT, now = Date.now()): Promise<string> {
  const header = b64urlEncode(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64urlEncode(enc.encode(JSON.stringify({
    aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject,
  })));
  const unsigned = `${header}.${claims}`;
  const key = await signingKey(publicKey, privateKey);
  const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(unsigned)));
  return `vapid t=${unsigned}.${b64urlEncode(signature)}, k=${publicKey}`;
}

/* ── التشفير aes128gcm ── */
async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}

/* يشفّر الرسالة لجهاز واحد: p256dh مفتاح الجهاز العام، وauth سرّه، كلاهما من اشتراكه.
   salt وsenderKeys للاختبار وحده؛ في الإرسال يُولَّدان جديدين لكل رسالة. */
export async function encryptPayload(payload: Bytes, p256dh: string, auth: string,
  salt = crypto.getRandomValues(new Uint8Array(16)), senderKeys?: CryptoKeyPair): Promise<Bytes> {
  const uaPublic = b64urlDecode(p256dh);
  const authSecret = b64urlDecode(auth);
  const sender = senderKeys ?? await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", sender.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, sender.privateKey, 256));
  const ikm = await hkdf(authSecret, ecdhSecret, concat(enc.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  /* سجل واحد أخير: الرسالة ثم بايت الفاصل 0x02. */
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, concat(payload, new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher);
}

export type PushSubscriptionRow = { id: string; endpoint: string; p256dh: string; auth: string };
export type PushMessage = { title: string; body: string; url?: string; tag?: string };
export type PushResult = { ok: boolean; gone: boolean; status: number };

/* إرسال رسالة إلى اشتراك واحد. ttl بالثواني: مدة بقاء الرسالة عند خدمة الإشعارات إن كان الجهاز مطفأً.
   topic: رسالة أحدث بالموضوع نفسه تحلّ محل الأقدم التي لم تصل بعد. */
export async function sendPush(sub: PushSubscriptionRow, message: PushMessage,
  { ttl = 12 * 3600, topic = "" }: { ttl?: number; topic?: string } = {}): Promise<PushResult> {
  const body = await encryptPayload(enc.encode(JSON.stringify(message)), sub.p256dh, sub.auth);
  const headers: Record<string, string> = {
    Authorization: await vapidHeader(sub.endpoint),
    "Content-Encoding": "aes128gcm",
    "Content-Type": "application/octet-stream",
    TTL: String(ttl),
    Urgency: "normal",
  };
  if (/^[A-Za-z0-9_-]{1,32}$/.test(topic)) headers.Topic = topic;
  try {
    const r = await fetch(sub.endpoint, { method: "POST", headers, body });
    await r.body?.cancel();
    return { ok: r.ok, gone: r.status === 404 || r.status === 410, status: r.status };
  } catch {
    return { ok: false, gone: false, status: 0 };
  }
}

/* إرسال إلى كل أجهزة الشخص (أو جهاز واحد منها بـendpoint)، وتسجيل نتيجة كل جهاز (المنتهي يُحذف).
   يعيد عدد الأجهزة وعدد ما وصل إليه. */
export async function pushToUser(uid: string, message: PushMessage,
  options?: { ttl?: number; topic?: string; endpoint?: string }): Promise<{ targets: number; delivered: number }> {
  if (!pushReady()) return { targets: 0, delivered: 0 };
  const targets = (await rpc("push_targets", { p_uid: uid }) as PushSubscriptionRow[] ?? [])
    .filter(t => !options?.endpoint || t.endpoint === options.endpoint);
  let delivered = 0;
  for (const sub of targets) {
    const r = await sendPush(sub, message, options);
    if (r.ok) delivered++;
    else console.error("push", r.status, new URL(sub.endpoint).host);
    await rpc("push_result", { p_id: sub.id, p_ok: r.ok, p_gone: r.gone }).catch(e => console.error("push_result", e));
  }
  return { targets: targets.length, delivered };
}
