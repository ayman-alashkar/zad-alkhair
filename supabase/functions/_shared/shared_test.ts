/* اختبارات المكتبة المشتركة: deno test --allow-env supabase/functions/_shared */
// مقارنة بسيطة دون مكتبات خارجية (الشبكة محدودة في بيئات البناء)
function assertEquals(actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error(`expected ${e}\n     got ${a}`);
}

Deno.env.set("TELEGRAM_BOT_TOKEN", "test-token");
Deno.env.set("SUPABASE_URL", "https://example.supabase.co");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service-key");

const { appLink, codeFromUrl, navRows, readerLink } = await import("./links.ts");
const { sendMessage } = await import("./telegram.ts");
const { loginToken, rpc } = await import("./supabase.ts");
const { ar, esc, inboxText, JUZ } = await import("./text.ts");

Deno.test("links: app, reader and the two message buttons", () => {
  assertEquals(appLink(), "https://zad-alkhair.net/");
  assertEquals(appLink(" ab12 ", "f".repeat(36)), `https://zad-alkhair.net/?login=${"f".repeat(36)}#AB12`);
  assertEquals(readerLink(), "https://zad-alkhair.net/quran-read/");
  assertEquals(readerLink("ab12", 7), "https://zad-alkhair.net/quran-read/?juz=7&code=AB12");
  assertEquals(readerLink("AB12", 31), "https://zad-alkhair.net/quran-read/?code=AB12");
  assertEquals(codeFromUrl(readerLink("ab12", 3)), "AB12");
  assertEquals(codeFromUrl("not a url"), "");
  assertEquals(navRows("AB12", "tok"), [[
    { text: "افتح زاد الخير", url: "https://zad-alkhair.net/?login=tok#AB12" },
    { text: "افتح المصحف", url: "https://zad-alkhair.net/quran-read/" },
  ]]);
  assertEquals(navRows()[0][0].url, "https://zad-alkhair.net/");
});

Deno.test("text: Arabic digits, HTML escaping, juz names", () => {
  assertEquals(ar(2026), "٢٠٢٦");
  assertEquals(esc("<b>a&b</b>"), "&lt;b&gt;a&amp;b&lt;/b&gt;");
  assertEquals(esc(undefined), "");
  assertEquals(JUZ.length, 30);
});

function mockFetch(handler: (url: string, body: Record<string, unknown>) => Response) {
  const original = globalThis.fetch;
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const body = JSON.parse(String(init?.body ?? "{}"));
    calls.push({ url, body });
    return Promise.resolve(handler(url, body));
  }) as typeof fetch;
  return { calls, restore: () => { globalThis.fetch = original; } };
}

Deno.test("sendMessage: HTML, buttons, and blocked users", async () => {
  let m = mockFetch(() => Response.json({ ok: true }));
  assertEquals(await sendMessage(5, "hi", [[{ text: "x", url: "https://a" }]]), { ok: true, blocked: false });
  assertEquals(m.calls[0].url, "https://api.telegram.org/bottest-token/sendMessage");
  assertEquals(m.calls[0].body, {
    chat_id: 5, text: "hi", parse_mode: "HTML", disable_web_page_preview: true,
    reply_markup: { inline_keyboard: [[{ text: "x", url: "https://a" }]] },
  });
  m.restore();

  m = mockFetch(() => Response.json({ ok: true }));
  await sendMessage(5, "hi");
  assertEquals("reply_markup" in m.calls[0].body, false);
  m.restore();

  m = mockFetch(() => Response.json({ description: "Forbidden: bot was blocked by the user" }, { status: 403 }));
  assertEquals(await sendMessage(5, "hi"), { ok: false, blocked: true, error: "Forbidden: bot was blocked by the user" });
  m.restore();

  m = mockFetch(() => Response.json({ description: "Bad Request: chat not found" }, { status: 400 }));
  assertEquals((await sendMessage(5, "hi")).blocked, true);
  m.restore();

  m = mockFetch(() => new Response("oops", { status: 502 }));
  assertEquals(await sendMessage(5, "hi"), { ok: false, blocked: false, error: "502" });
  m.restore();
});

Deno.test("rpc and loginToken", async () => {
  const token = "a".repeat(36);
  let m = mockFetch((url) => url.endsWith("/issue_login_link") ? Response.json(token) : Response.json({ ok: true }));
  assertEquals(await rpc("get_state", { p_code: "AB12" }), { ok: true });
  assertEquals(m.calls[0].url, "https://example.supabase.co/rest/v1/rpc/get_state");
  assertEquals(await loginToken(5), token);
  assertEquals(m.calls[1].body, { p_chat: 5 });
  m.restore();

  m = mockFetch(() => new Response("boom", { status: 500 }));
  assertEquals(await loginToken(5), "");
  m.restore();

  m = mockFetch(() => Response.json(null));
  assertEquals(await loginToken(5), "");
  m.restore();
});

/* إشعارات التطبيق: التشفير تحقّقنا منه مرة بمكتبتَي Node المرجعيتين (http_ece وweb-push)، وهذا
   الاختبار يفك الرسالة من جهة الجهاز بالخطوات القياسية نفسها (RFC 8291)، فيثبت أنها لم تتغير. */
const { b64urlDecode, b64urlEncode, encryptPayload, vapidHeader } = await import("./push.ts");

Deno.test("push: aes128gcm decrypts on the device side, and the VAPID header verifies", async () => {
  const te = new TextEncoder();
  const ua = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const uaPublic = new Uint8Array(await crypto.subtle.exportKey("raw", ua.publicKey));
  const authSecret = crypto.getRandomValues(new Uint8Array(16));
  const message = { title: "تذكير بجزئك", body: "الجزء ١٢" };
  const record = await encryptPayload(te.encode(JSON.stringify(message)), b64urlEncode(uaPublic), b64urlEncode(authSecret));

  const salt = record.slice(0, 16), idlen = record[20], asPublic = record.slice(21, 21 + idlen), cipher = record.slice(21 + idlen);
  assertEquals([...record.slice(16, 20)], [0, 0, 16, 0]);
  const hkdf = async (s: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, n: number) => new Uint8Array(await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: s, info }, await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), n * 8));
  const asKey = await crypto.subtle.importKey("raw", asPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, ua.privateKey, 256));
  const info = new Uint8Array([...te.encode("WebPush: info\0"), ...uaPublic, ...asPublic]);
  const ikm = await hkdf(authSecret, ecdh, info, 32);
  const cek = await crypto.subtle.importKey("raw", await hkdf(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["decrypt"]);
  const nonce = await hkdf(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, cek, cipher));
  assertEquals(plain[plain.length - 1], 2);
  assertEquals(JSON.parse(new TextDecoder().decode(plain.slice(0, -1))), message);

  const signer = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pub = b64urlEncode(new Uint8Array(await crypto.subtle.exportKey("raw", signer.publicKey)));
  const d = (await crypto.subtle.exportKey("jwk", signer.privateKey)).d!;
  const header = await vapidHeader("https://web.push.apple.com/abc", pub, d, "mailto:support@zad-alkhair.net", 1_800_000_000_000);
  const m = header.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/)!;
  assertEquals(m[4], pub);
  assertEquals(JSON.parse(new TextDecoder().decode(b64urlDecode(m[2]))),
    { aud: "https://web.push.apple.com", exp: 1_800_000_000 + 12 * 3600, sub: "mailto:support@zad-alkhair.net" });
  const valid = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, signer.publicKey, b64urlDecode(m[3]), te.encode(`${m[1]}.${m[2]}`));
  assertEquals(valid, true);
});

/* طريق التسليم: تيليغرام برقم المحادثة، والحظر يغلق التسليم؛ وطريق بلا هدف لا يُعاد. */
const { deliver, khatmahTopic } = await import("./deliver.ts");

Deno.test("deliver: Telegram by chat, permanent on a block, and no retry without a target", async () => {
  const calls: number[] = [];
  const ok = await deliver({ channel: "telegram", chatId: 42 }, chat => { calls.push(chat); return Promise.resolve({ ok: true, blocked: false }); },
    { title: "t", body: "b" });
  assertEquals(ok, { ok: true, permanent: false, error: undefined });
  assertEquals(calls, [42]);
  const noChat = await deliver({ channel: "telegram", chatId: null }, () => { throw new Error("must not send"); }, { title: "t", body: "b" });
  assertEquals(noChat, { ok: false, permanent: true });
  const noUser = await deliver({ channel: "push", userId: null }, () => { throw new Error("must not send"); }, { title: "t", body: "b" });
  assertEquals(noUser, { ok: false, permanent: true });
  const network = await deliver({ channel: "telegram", chatId: 7 }, () => Promise.reject(new Error("down")), { title: "t", body: "b" });
  assertEquals(network.ok, false);
  assertEquals(network.permanent, false);
  assertEquals(khatmahTopic("87ve"), "khatmah-87VE");
});

Deno.test("sessionUser: only a valid user session yields an id", async () => {
  const { sessionUser } = await import("./session.ts");
  const req = (auth?: string) => new Request("https://x", { headers: auth ? { authorization: auth } : {} });
  const ok = (() => Promise.resolve(new Response(JSON.stringify({ id: "u-1" })))) as typeof fetch;
  const denied = (() => Promise.resolve(new Response("{}", { status: 401 }))) as typeof fetch;
  const down = (() => Promise.reject(new Error("offline"))) as typeof fetch;
  if (await sessionUser(req("Bearer t"), ok) !== "u-1") throw new Error("valid session");
  if (await sessionUser(req(), ok) !== null) throw new Error("no header");
  if (await sessionUser(req("Basic x"), ok) !== null) throw new Error("not bearer");
  if (await sessionUser(req("Bearer anon"), denied) !== null) throw new Error("rejected token");
  if (await sessionUser(req("Bearer t"), down) !== null) throw new Error("network failure");
});

Deno.test("deliver: an account's copy goes to the inbox in full, and Telegram still gets its message", async () => {
  const rpcs: Array<{ fn: string; body: Record<string, unknown> }> = [];
  const real = globalThis.fetch;
  globalThis.fetch = ((url: string, init?: RequestInit) => {
    const fn = String(url).split("/rpc/")[1];
    rpcs.push({ fn, body: JSON.parse(String(init?.body ?? "{}")) });
    return Promise.resolve(new Response(JSON.stringify(fn === "inbox_add" ? "11111111-2222-3333-4444-555555555555" : null)));
  }) as typeof fetch;
  try {
    const sent: number[] = [];
    await deliver({ channel: "telegram", chatId: 9, userId: "u-1" }, chat => { sent.push(chat); return Promise.resolve({ ok: true, blocked: false }); },
      { title: "ختمة", body: "مقطوع…" }, "", { kind: "message", code: "abcd", body: "الرسالة كاملة" });
    assertEquals(sent, [9]);
    assertEquals(rpcs[0].fn, "inbox_add");
    assertEquals([rpcs[0].body.p_uid, rpcs[0].body.p_kind, rpcs[0].body.p_title, rpcs[0].body.p_body], ["u-1", "message", "ختمة", "الرسالة كاملة"]);
    /* عضو قديم بلا حساب: لا نسخة. */
    rpcs.length = 0;
    await deliver({ channel: "telegram", chatId: 9 }, () => Promise.resolve({ ok: true, blocked: false }), { title: "t", body: "b" }, "", { kind: "reminder", code: "abcd" });
    assertEquals(rpcs.length, 0);
  } finally { globalThis.fetch = real; }
});

Deno.test("inboxText: the Telegram message without its header, tags or Telegram-only question, links kept", () => {
  const html = `🕌 <b>زاد الخير</b> — اليوم آخر يوم\n\nالسلام عليكم يا <b>سالم &amp; أهله</b>\n\n• الجزء ١٢\n  📖 من <a href="https://x.test/quran-read/?juz=12&amp;k=AB">هنا</a>\n\n\n\nآخر\n\nــــــ\nهل صادفت آية؟`;
  assertEquals(inboxText(html, "ــــــ"),
    "السلام عليكم يا سالم & أهله\n\n• الجزء ١٢\n  📖 من [[هنا|https://x.test/quran-read/?juz=12&k=AB]]\n\nآخر");
});
