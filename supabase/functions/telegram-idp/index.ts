/* مزوّد هوية تيليغرام لـSupabase Auth (custom:zad-telegram).
   الدخول نفسه بزر البوت: المتصفح يطلب رمزًا (account_tg_start)، ويؤكد صاحب تيليغرام في البوت
   (account_tg_confirm). ثم يسأل المتصفح هنا (/claim) حتى يصل التأكيد، فتصدر الوظيفة رمز هوية
   (ID token) موقّعًا فيه رقم محادثته الحقيقي، والمتصفح يعطيه Supabase Auth
   (grant_type=id_token) فينال جلسة حساب Supabase.
   ويقرأ Supabase من هنا وثيقة الاكتشاف والمفتاح العام (/.well-known/openid-configuration و/jwks).
   مفتاح التوقيع يولَّد أول مرة ويُحفظ في القاعدة (private.idp_keys). */
import { rpc } from "../_shared/supabase.ts";

const ISSUER = "https://webqpbcijjbawatykoxe.supabase.co/functions/v1/telegram-idp";
export const CLIENT_ID = "zad-alkhair-web";
const TOKEN_SECONDS = 300;
const ALG = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
};
const json = (body: unknown, status = 200, cache = "no-store") =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": cache } });

type Key = { kid: string; private: JsonWebKey; public: JsonWebKey };
let cached: Key | null = null;
async function signingKey(): Promise<Key> {
  if (cached) return cached;
  let key: Key | null = await rpc("idp_key_current");
  if (!key) {
    const pair = await crypto.subtle.generateKey({ ...ALG, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ["sign", "verify"]);
    const kid = crypto.randomUUID();
    const priv = await crypto.subtle.exportKey("jwk", pair.privateKey);
    const pub = await crypto.subtle.exportKey("jwk", pair.publicKey);
    key = await rpc("idp_key_add", {
      p_kid: kid, p_private: priv,
      p_public: { kty: pub.kty, n: pub.n, e: pub.e, kid, alg: "RS256", use: "sig" },
    });
  }
  cached = key!;
  return cached;
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const enc = (value: unknown) => b64url(new TextEncoder().encode(JSON.stringify(value)));
export async function signToken(claims: Record<string, unknown>, key: Key) {
  const head = enc({ alg: "RS256", typ: "JWT", kid: key.kid });
  const body = enc(claims);
  const cryptoKey = await crypto.subtle.importKey("jwk", { ...key.private, alg: "RS256" }, ALG, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign(ALG, cryptoKey, new TextEncoder().encode(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}

async function claim(req: Request) {
  let input: { nonce?: string; device?: string } = {};
  try { input = await req.json(); } catch { /**/ }
  const r = await rpc("account_tg_claim", { p_nonce: input.nonce ?? null, p_device: input.device ?? null });
  if (!r?.ok) return json({ ok: false, pending: !!r?.pending });
  const now = Math.floor(Date.now() / 1000);
  const name = [r.first, r.last].filter(Boolean).join(" ");
  const token = await signToken({
    iss: ISSUER, aud: CLIENT_ID, sub: String(r.chat), iat: now, exp: now + TOKEN_SECONDS,
    ...(name ? { name } : {}), ...(r.username ? { preferred_username: r.username } : {}), ...(r.first ? { given_name: r.first } : {}), ...(r.last ? { family_name: r.last } : {}),
  }, await signingKey());
  return json({ ok: true, id_token: token, memberships: r.memberships ?? [] });
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const path = new URL(req.url).pathname.replace(/^.*\/telegram-idp/, "") || "/";
  try {
    if (path === "/.well-known/openid-configuration") {
      return json({
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/authorize`,
        token_endpoint: `${ISSUER}/token`,
        jwks_uri: `${ISSUER}/jwks`,
        response_types_supported: ["code", "id_token"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["RS256"],
        scopes_supported: ["openid", "profile"],
        claims_supported: ["sub", "name", "given_name", "family_name", "preferred_username"],
      }, 200, "public, max-age=3600");
    }
    if (path === "/jwks") return json({ keys: (await rpc("idp_keys_public")) ?? [] }, 200, "public, max-age=600");
    if (path === "/claim" && req.method === "POST") return await claim(req);
    /* لا دخول بالتحويل عبر هذا المزوّد: الدخول بزر البوت ثم رمز الهوية وحده. */
    if (path === "/authorize" || path === "/token") return json({ error: "unsupported_flow" }, 400);
    return json({ error: "not_found" }, 404);
  } catch (e) {
    console.error(e);
    return json({ error: "server_error" }, 500);
  }
});
