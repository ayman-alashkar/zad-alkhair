/* اختبارات متصفح حقيقي. تلتقط ما لا تراه اختبارات الشيفرة: عنصر مخفي تحت
   الشريط السفلي، أو خطأ JavaScript يوقف الصفحة. لا تتصل بالقاعدة الحقيقية: كل نداء إلى
   Supabase يُجاب ببيانات وهمية، وكل طلب خارجي آخر يُمنع.

   التشغيل: npm run test:browser (Chromium) أو ZAD_BROWSER=webkit npm run test:browser.
   على جهاز فيه Chrome: CHROME_PATH=/usr/bin/google-chrome npm run test:browser */
import nodeTest from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { chromium, webkit } from "playwright";

/* ZAD_SHARD=k/n يشغّل اختبار كل n بدءًا من k، فتتوزع الاختبارات على n من مهام CI تعمل معًا.
   الاختبارات مستقلة (لكل منها سياق متصفح جديد)، والتوزيع بالترتيب لا يتغير بين تشغيل وآخر. */
const [SHARD, SHARDS] = (process.env.ZAD_SHARD || "1/1").split("/").map(Number);
let testIndex = 0;
const test = (...args) => { if (testIndex++ % SHARDS === SHARD - 1) nodeTest(...args); };
test.before = nodeTest.before;
test.after = nodeTest.after;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PORT = 4391;
const BASE = `http://127.0.0.1:${PORT}`;
const ENGINE = process.env.ZAD_BROWSER || "chromium";
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

let server, browser;

test.before(async () => {
  server = spawn(process.execPath, ["scripts/serve.cjs"], { cwd: root, env: { ...process.env, PORT: String(PORT) }, stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(BASE + "/")).ok) break; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  const engine = { chromium, webkit }[ENGINE];
  assert.ok(engine, `Unsupported browser engine: ${ENGINE}`);
  const chromePath = ENGINE === "chromium" && process.env.CHROME_PATH;
  browser = await engine.launch(chromePath ? { executablePath: chromePath, args: ["--no-sandbox"] } : {});
});

test.after(async () => {
  await browser?.close();
  server?.kill();
});

/* صفحة هاتف افتراضيًّا، مع ردود وهمية لنداءات القاعدة. */
async function appPage({ profile = PHONE, rpc = {}, storage = {}, realtime = () => {} } = {}) {
  const context = await browser.newContext({ ...profile, serviceWorkers: "block" });
  /* اتصال Realtime لا يخرج إلى الخادم الحقيقي أبدًا: يُجاب هنا (أو لا يُجاب). */
  await context.routeWebSocket(/\/realtime\/v1\/websocket/, realtime);
  await context.addInitScript(items => {
    for (const [k, v] of Object.entries(items)) localStorage.setItem(k, v);
  }, { "zad:guide-v3": "1", ...storage });   // دليل الاستخدام مقروء في الفحوص، إلا فحصه
  await context.route(url => !url.href.startsWith(BASE), async route => {
    const m = route.request().url().match(/\/rest\/v1\/rpc\/([a-z_]+)/);
    if (m) {
      const body = m[1] in rpc ? rpc[m[1]] : null;
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    }
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  /* WebKit يعلن طلبًا ألغاه انتقالٌ أو إعادة تحميل خطأً في الصفحة («due to access control checks»)، ولو
     التقطه الكود (getJson في card/data.mjs يعيد null). ليس خطأً من التطبيق، فلا يُعدّ. */
  page.on("pageerror", e => { const m = String(e); if (!(m.includes("due to access control checks") && m.includes(new URL(BASE).host))) errors.push(m); });
  return { page, errors, context };
}

/* الختمات بالحساب: جلسة حساب مكتمل على الجهاز، وحالة ختمة كما تعيدها khatmah_view.
   me: عضوية صاحب الجلسة (null للزائر). */
const ACCOUNT = { "zad:account": JSON.stringify({ access_token: "access", refresh_token: "refresh", expires_at: Math.floor(Date.now() / 1000) + 3600,
  user_id: "u-me", first: "أنا", family: "", providers: ["custom:zad-telegram"], complete: true }) };
function kstate({ me = "me", organizer = false, juz = () => ({ status: "free", ownerId: null }), roundNo = 1, members } = {}) {
  return { code: "ABCD", title: "ختمتي", dedication: "", endDate: "2030-01-01", reminderHour: 20, reminderMinute: 0, accessType: "private",
    organizerId: "org", roundNo,
    members: members || [{ id: "me", name: "أنا", kind: "account", exempt: false, quiet: organizer ? false : null },
      { id: "org", name: "المشرف", kind: "account", exempt: false, quiet: organizer ? false : null }],
    juz: Array.from({ length: 30 }, (_, i) => juz(i)),
    me: me ? { id: me, organizer, reminderHour: null, reminderMinute: null, exempt: false, nameCustom: false } : null };
}
const json = body => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

/* القارئ الحقيقي بصفحات المصحف وخطوطه المحلية (data/qcf-v4)، دون صوت أو بيانات خارجية. */
async function readerPage({ profile = PHONE, theme = "light", guide = false } = {}) {
  return appPage({ profile, storage: { "zad:qcf4:theme": theme, ...(guide ? { "zad:guide-v3": "" } : {}) } });
}
/* أول آية في السطر الأخير من صفحة، من بيانات الصفحة نفسها. */
function lastLineVerse(p) {
  const data = JSON.parse(readFileSync(path.join(root, `data/qcf-v4/pages/${String(p).padStart(3, "0")}.json`), "utf8"));
  const key = data.lines.at(-1).words.find(w => w.verse_key).verse_key, [surah, ayah] = key.split(":").map(Number);
  return { surah, ayah, key };
}

/* زر الوضع في القارئ (appearance.mjs): يبدّل الوضع ويحفظه. (readerPage يضبط الوضع عند كل تحميل،
   فالحفظ يُفحص في التخزين لا بإعادة التحميل.) */
test("the reader's theme button switches to night and saves it", async () => {
  const { page, errors, context } = await readerPage();
  await page.goto(BASE + "/quran-read/?page=3");
  await page.locator('.page[data-page="3"] .word').first().waitFor();
  assert.equal(await page.getAttribute("html", "data-theme"), "light");
  await page.evaluate(() => document.getElementById("themeBtn").click());
  assert.equal(await page.getAttribute("html", "data-theme"), "dark");
  assert.equal(await page.getAttribute("#themeBtn", "aria-label"), "تفعيل الوضع النهاري");
  assert.equal(await page.evaluate(() => localStorage.getItem("zad:qcf4:theme")), "dark");
  assert.deepEqual(errors, []);
  await context.close();
});

/* «نسخ» يأخذ الآية بالرسم العثماني من نص تنزيل، لا الإملاء المبسّط المرافق لخطوط الصفحة. */
test("copying an ayah gives its Uthmani text from Tanzil, not the simplified text behind the page fonts", async () => {
  const tanzil = Object.fromEntries(readFileSync(path.join(root, "data/quran-uthmani/tanzil-uthmani-1.1.txt"), "utf8")
    .split("\n").filter(line => /^\d/.test(line)).map(line => { const [s, a, t] = line.split("|"); return [`${s}:${a}`, t]; }));
  const { page, errors, context } = await readerPage();
  /* يُلتقط ما يُكتب في الحافظة، فيعمل الاختبار في Chromium وWebKit دون أذونات الحافظة. */
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async text => { window.__copied = text; } } });
  });
  await page.goto(BASE + "/quran-read/?page=9");
  /* نص الصفحة التجريبية المبسّط «نص تجريبي»، فلا يوافق نص تنزيل إلا إن جاء منه. */
  const word = page.locator('.page[data-page="9"] .line:first-child .verse-segment').first();
  await word.waitFor();
  /* ضغطة مطوّلة تفتح قائمة الآية. */
  const box = await word.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  await page.click('[data-act="share"]');
  await page.click('[data-share="copy"]');
  await page.waitForFunction(() => typeof window.__copied === "string", null, { timeout: 3000 });
  const copied = await page.evaluate(() => window.__copied);
  /* الآية المنسوخة هي التي يذكرها سطرها الثاني (قد تختلف الآية التي تحت المؤشر بين المحركين). */
  const [, digits] = copied.split("\n")[1].match(/^سورة البقرة، الآية ([٠-٩]+)$/) || [];
  assert.ok(digits, copied);
  const ayah = [...digits].map(d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).join("");
  assert.equal(copied.split("\n")[0], `﴿${tanzil[`2:${ayah}`]}﴾`);
  assert.deepEqual(errors, []);
  await context.close();
});

/* هل العنصر هو ما يظهر فعلًا في منتصفه، لا شيءٌ يغطيه؟ */
const isOnTop = (page, selector) => page.$eval(selector, el => {
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height || r.bottom > innerHeight || r.top < 0) return false;
  /* التنبيه لا يستقبل اللمس (pointer-events:none)، فيُفعَّل لحظةَ الفحص وحدها. */
  const before = el.style.pointerEvents;
  el.style.pointerEvents = "auto";
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  el.style.pointerEvents = before;
  return hit === el || el.contains(hit);
});

/* تنظيف متأخر لصفحة غادرها القارئ (بعد أن وصلت جاراتها) لا يمس الصفحة المفتوحة الآن: كان يحذف خطها
   فور اكتماله، فتبقى بحروف لا تُقرأ حتى التقليب، أو يفرّغها (٣٠ نوفمبر). */
test("a late font clean-up for a page left behind never empties or unfonts the page now open", async () => {
  const { page, errors, context } = await readerPage();
  await page.goto(BASE + "/quran-read/?page=300");
  await page.locator('.page[data-page="300"] .word').first().waitFor();
  /* جارة صفحة الناس تصل متأخرة (فيتأخر تحرير مركزه ٦٠٤)، وخط الفاتحة أكثر تأخرًا. */
  const slow = ms => async route => { await new Promise(r => setTimeout(r, ms)); await route.continue(); };
  await page.route(/\/fonts\/qcf-v4\/p603\.woff2/, slow(1500));
  await page.route(/\/fonts\/qcf-v4\/p[12]\.woff2/, slow(2600));
  const openSurah = async name => {
    await page.evaluate(() => document.querySelector('.page[data-page] .page-meta-link[data-index-tab="s"]')?.click());
    const row = page.locator(".quran-index-row-main", { hasText: name }).first();
    await row.waitFor();
    await row.evaluate(el => el.click());
  };
  await openSurah("سورة الناس");
  await page.locator('.page[data-page="604"] .word').first().waitFor();
  await openSurah("سورة الفاتحة");
  await page.locator('.page[data-page="1"] .word').first().waitFor({ timeout: 10000 });
  await page.waitForTimeout(1500);
  const state = await page.evaluate(() => ({
    loaded: document.querySelector('.page[data-page="1"]').dataset.loaded,
    words: document.querySelectorAll('.page[data-page="1"] .word').length,
    font: [...document.fonts].filter(f => f.family === "QCFV4_P001").map(f => f.status),
  }));
  assert.equal(state.loaded, "1", "page 1 stays drawn");
  assert.ok(state.words > 0, "page 1 keeps its words");
  assert.deepEqual(state.font, ["loaded"], "page 1 keeps its font");
  assert.deepEqual(errors, []);
  await context.close();
});

/* خط كل صفحة ملوّن. تراكمها كلها أثناء التقليب كان يبطئ كل إعادة رسم حتى انهار Chromium
   على Windows (٢٦ نوفمبر)، فلا يبقى إلا خطوط الصفحات القريبة وألوانها. وتُضاف الخطوط دفعات
   وتُحذف دفعات (mushaf.mjs) لأن كل إضافة أو حذف يعيد ترتيب الصفحات المرسومة: فالسقف حدّ الحذف
   (٢٤) ودفعة واحدة فوقه، لا ٦٠٤. */
test("paging through the mushaf keeps only nearby page fonts and their colours", async () => {
  const { page, errors, context } = await readerPage();
  await page.goto(BASE + "/quran-read/?page=20");
  await page.locator('.page[data-page="20"] .word').first().waitFor();
  /* يُقلَّب حتى تُرسم الصفحة ٤٤ لا عددًا ثابتًا من الضغطات: قد يتجاهل WebKit ضغطة أثناء انتقال سابق. */
  const page44 = page.locator('.page[data-page="44"] .word').first();
  for (let i = 0; i < 80 && !(await page44.isVisible()); i++) {
    await page.evaluate(() => document.getElementById("nextBtn").click());
    await page.waitForTimeout(120);
  }
  await page44.waitFor();
  /* التحرير يلي جلب الصفحات المجاورة، وتُعدّ الصفحة الحالية في WebKit بموضع التمرير
     فقد تكون ٤٣ لحظة آخر تحرير؛ فيُفحص أن الباقي نافذة صغيرة حول الصفحة لا عددها المطلق. */
  await page.waitForTimeout(800);
  const kept = await page.evaluate(() => ({
    fonts: [...document.fonts].filter(f => /^QCFV4_P\d{3}$/.test(f.family)).map(f => Number(f.family.slice(7))),
    palettes: [...document.querySelectorAll("style[data-qfont]")].map(s => Number(s.dataset.qfont.slice(7))),
  }));
  assert.ok(kept.fonts.length <= 32, `only nearby page fonts stay loaded, got ${kept.fonts.length}`);
  assert.ok(Math.max(...kept.fonts) - Math.min(...kept.fonts) <= 32, `kept fonts form a small window: ${kept.fonts}`);
  assert.ok(kept.fonts.includes(44), `the current page keeps its font: ${kept.fonts}`);
  assert.ok(kept.palettes.every(n => kept.fonts.includes(n)), `colours only for loaded fonts: ${kept.palettes}`);
  assert.ok(kept.palettes.includes(44), "the current page keeps its colours");
  assert.deepEqual(errors, []);
  await context.close();
});

/* بلاغ ١٧ ديسمبر: عند التقليب السريع ظهرت الصفحة لحظةً بخط صغير ثم كبرت. الصفحة المرسومة تبقى
   مخفية حتى يُضبط مقاس خطها، فلا يُرى في أي إطار نصٌّ لم يُضبط. */
test("fast page turns never show a page before its text is fitted", async () => {
  const { page, errors, context } = await readerPage();
  await page.goto(BASE + "/quran-read/?page=100");
  await page.locator('.page[data-page="100"] .word').first().waitFor();
  await page.evaluate(() => {
    window.__unfitted = 0;
    const tick = () => {
      for (const p of document.querySelectorAll('.page[data-loaded="1"]')) {
        const r = p.getBoundingClientRect();
        if (r.right <= 0 || r.left >= innerWidth) continue;
        const line = p.querySelector(".line-inner:not(.surah-line):not(.bismillah-line)");
        const mushaf = p.querySelector(".mushaf");
        if (line && !line.style.fontSize && mushaf && getComputedStyle(mushaf).visibility !== "hidden") window.__unfitted++;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  for (let i = 0; i < 10; i++) {
    await page.evaluate(() => document.getElementById("nextBtn").click());
    await page.waitForTimeout(90);
  }
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => window.__unfitted), 0, "no frame shows an unfitted page");
  assert.deepEqual(errors, []);
  await context.close();
});

test("home opens on a phone without script errors and shows the bottom tabs", async () => {
  const { page, errors, context } = await appPage();
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.waitForTimeout(800);
  assert.ok(await page.isVisible("#zk-tabs"), "bottom tabs visible");
  assert.deepEqual(errors, []);
  await context.close();
});

/* إحصاءات الاستعمال: القسم الظاهر يُعدّ مرة، ويُرسل المجموع عند مغادرة الصفحة. */
test("usage stats count the shown sections and send them when the page is left", async () => {
  const { page, errors, context } = await appPage();
  const sent = [];
  /* المتصفح الآلي لا يُعدّ؛ هنا يُقدَّم كهاتف عادي ليُختبر العدّ نفسه. */
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => false });
    Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36" });
  });
  page.on("request", r => { if (r.url().includes("/rpc/record_usage")) sent.push(JSON.parse(r.postData())); });
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.waitForTimeout(900);
  await page.click("#zk-launch-prayer");
  await page.waitForTimeout(900);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await page.waitForTimeout(400);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].p_counts, { home: 1, prayer: 1 });
  assert.match(sent[0].p_device, /^[0-9a-f-]{36}$/);
  assert.equal(await page.evaluate(() => localStorage.getItem("zad:usage-v1")), "{}");
  assert.deepEqual(errors, []);
  await context.close();
});

/* المصحف تحت مشغّل التلاوة لا يُرسم؛ وعند «اقرأ مع التلاوة» يعود ويُضبط بالوضع الذي اختير في المشغّل. */
test("the mushaf is not drawn under the recitation player and comes back fitted after it", async () => {
  const { page, errors, context } = await readerPage();
  await page.goto(BASE + "/quran-listen/?from=zad", { waitUntil: "load" });
  await page.waitForSelector(".zad-listen .zl-theme");
  const hidden = () => page.evaluate(() => getComputedStyle(document.getElementById("reader")).contentVisibility);
  const supported = await hidden() !== undefined;
  if (supported) assert.equal(await hidden(), "hidden");
  await page.click(".zad-listen .zl-theme");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "dark");
  await page.click(".zad-listen .zl-read");
  await page.waitForFunction(() => !document.querySelector(".zad-listen"));
  if (supported) assert.equal(await hidden(), "visible");
  await page.waitForSelector('.page[data-loaded="1"] .line');
  const box = await page.evaluate(() => { const r = document.querySelector('.page[data-loaded="1"]').getBoundingClientRect(); return { w: r.width, h: r.height }; });
  assert.ok(box.w > 200 && box.h > 200, `page drawn after the player (${box.w}x${box.h})`);
  assert.deepEqual(errors, []);
  await context.close();
});

test("usage stats tell the recitation player from the mushaf in the reader page", async () => {
  const { page, errors, context } = await readerPage();
  const sent = [];
  /* المتصفح الآلي لا يُعدّ؛ هنا يُقدَّم كهاتف عادي ليُختبر العدّ نفسه. */
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => false });
    Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36" });
  });
  page.on("request", r => { if (r.url().includes("/rpc/record_usage")) sent.push(JSON.parse(r.postData())); });
  await page.goto(BASE + "/quran-listen/?from=zad", { waitUntil: "load" });
  await page.waitForSelector(".zad-listen");
  await page.waitForTimeout(900);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await page.waitForTimeout(400);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].p_counts.listen, 1);
  assert.equal(sent[0].p_counts.reader, undefined);
  assert.deepEqual(errors, []);
  await context.close();
});

/* ميزات الحافظ: المصحف بروايته وبالتجويد، وما ظهر في بطاقة الكلمة والتفسير المختار فيها، مرة لكل فتح للبطاقة. */
test("usage stats count the riwaya, tajweed, card sections and the chosen tafsir", async () => {
  const { page, errors, context } = await readerPage();
  const sent = [];
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => false });
    Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36" });
  });
  page.on("request", r => { if (r.url().includes("/rpc/record_usage")) sent.push(JSON.parse(r.postData())); });
  try {
    await page.goto(BASE + "/quran-read/?page=3", { waitUntil: "load" });
    const root = page.locator('.page[data-page="3"]');
    await root.locator(".word.end").first().waitFor({ state: "attached" });
    await page.waitForTimeout(900);
    await page.locator("#tajweedBtn").evaluate(b => b.click());
    await root.locator(".line:first-child .verse-segment").first().tap();
    await page.locator("#tafsirBtn").tap();
    await page.locator(".zc-sheet .zc-chip").first().waitFor();
    await page.locator(".zc-sheet .zc-chip", { hasText: "القرطبي" }).click();
    await page.waitForFunction(() => document.querySelector(".zc-sheet .zc-chip.on")?.textContent === "القرطبي");
    await page.locator(".zc-sheet .tafsir-nav-btn").last().click();   // الآية التالية: لا يُعدّ القسم مرة ثانية
    await page.waitForTimeout(300);
    await page.locator(".zc-sheet .zc-more").click();
    await page.waitForTimeout(300);
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await page.waitForTimeout(400);
    /* الإرسال الأول بعد ٤ ثوانٍ من الفتح (usage.mjs)، فإن كان المتصفح بطيئًا وصل ما بعده في إرسال ثانٍ عند
       pagehide. المهم مجموع ما وصل، لا عدد الطلبات. */
    assert.ok(sent.length >= 1 && sent.length <= 2, `one or two reports (${sent.length})`);
    const f = {}, c = {};
    for (const b of sent) {
      for (const [k, n] of Object.entries(b.p_features || {})) f[k] = (f[k] || 0) + n;
      for (const [k, n] of Object.entries(b.p_counts || {})) c[k] = (c[k] || 0) + n;
    }
    assert.equal(f["riwaya.hafs"], 1);
    assert.equal(f.tajweed, 1);
    assert.equal(f["card.tafsir"], 1);
    assert.equal(f["tafsir.al-qurtubi"], 1);
    assert.equal(f["card.more"], 1);
    assert.equal(c.reader, 1);
    assert.equal(c["card.tafsir"], undefined, "features are not mixed into the base counts");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/* هواتف أندرويد كثيرة عرضها ٣٦٠، ويقلّ العرض أكثر حين يكبّر المستخدم الخط من إعدادات الهاتف.
   صف المواقيت يبقى سطرًا واحدًا لكل وقت، دون انكسار أو فيض خارج خانته. */
test("the home prayer row keeps every time on one line down to a 320px-wide page", async () => {
  const prayer = JSON.stringify({ land: "اليابان", city: "ناها", lat: 26.2124, lng: 127.6809, tz: "Asia/Tokyo", method: "MuslimWorldLeague", madhab: "Shafi" });
  for (const width of [320, 360]) {
    const { page, errors, context } = await appPage({
      profile: { ...PHONE, viewport: { width, height: 844 } },
      storage: { "zad:prayer": prayer }
    });
    await page.clock.setFixedTime(new Date("2026-11-06T00:45:00+09:00"));
    await page.goto(BASE + "/", { waitUntil: "load" });
    await page.waitForSelector(".zt-prayers li");
    const cells = await page.$$eval(".zt-prayers li", items => items.map(li => {
      const t = li.querySelector(".t");
      return { text: li.innerText, fits: li.scrollWidth <= li.clientWidth, lines: Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight || "0") || 1) };
    }));
    assert.equal(cells.length, 5, `${width}px`);
    for (const c of cells) {
      assert.ok(c.fits, `${width}px: «${c.text}» spills out of its cell`);
      assert.ok(c.lines <= 1, `${width}px: «${c.text}» wraps`);
      assert.doesNotMatch(c.text, /صباحًا|ظهرًا|عصرًا|مساءً/, "the prayer name already tells the time of day");
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test("records cold home startup at phone and desktop sizes", async t => {
  for (const [label, profile] of [["phone", PHONE], ["desktop", { viewport: { width: 1440, height: 900 } }]]) {
    const samples = [];
    for (let sample = 0; sample < 3; sample++) {
      const { page, errors, context } = await appPage({ profile });
      try {
        await page.addInitScript(() => {
          const observer = new MutationObserver(() => {
            if (!document.querySelector("#zk-launch.zk-home-ready")) return;
            performance.mark("zad-home-ready");
            observer.disconnect();
          });
          observer.observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] });
        });
        await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
        await page.locator("#zk-launch.zk-home-ready").waitFor();
        const readyMs = await page.evaluate(() => performance.getEntriesByName("zad-home-ready")[0]?.startTime);
        assert.ok(Number.isFinite(readyMs), "home readiness was measured");
        assert.deepEqual(errors, []);
        samples.push(Math.round(readyMs));
      } finally {
        await context.close();
      }
    }
    samples.sort((a, b) => a - b);
    t.diagnostic(`${ENGINE} ${label} home ready: median ${samples[1]} ms (${samples.join(", ")} ms)`);
  }
});

test("a tall dialog's last button and a toast are not hidden by the bottom tabs", async () => {
  const { page, errors, context } = await appPage();
  /* «شارك التطبيق» دون مشاركة النظام: ينسخ الرابط ويُظهر تنبيهًا. */
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => {} }, configurable: true });
  });
  await page.setViewportSize({ width: 390, height: 520 });   /* شاشة قصيرة: التعليمات حوار طويل يُمرَّر */
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.waitForTimeout(500);
  await page.click("#zt-menu-btn");
  await page.click("#zt-help");
  await page.waitForSelector("#h-close");
  await page.evaluate(() => { document.querySelector(".modal .frame").scrollTop = 1e6; });
  await page.waitForTimeout(400);
  assert.ok(await isOnTop(page, "#h-close"), "the dialog's last button is reachable");
  await page.click("#h-close");
  await page.waitForSelector("#h-close", { state: "detached" });
  await page.click("#zt-menu-btn");
  await page.click("#zt-share-app");
  await page.waitForFunction(() => document.getElementById("toast")?.textContent === "نُسخ الرابط");
  assert.ok(await isOnTop(page, "#toast"), "toast visible");
  assert.deepEqual(errors, []);
  await context.close();
});

test("a khatmah card says «افتح الختمة» for one of my khatmahs and opens it without a code", async () => {
  const cards = [
    { publicId: "p-mine", title: "ختمتي", accessType: "private", participantCount: 5, reservedCount: 10, doneCount: 2, endDate: "2030-01-01" },
    { publicId: "p-other", title: "ختمة أخرى", accessType: "private", participantCount: 3, reservedCount: 4, doneCount: 1, endDate: "2030-01-01" }
  ];
  const { page, errors, context } = await appPage({
    rpc: { list_active_khatmahs: cards, khatmah_mine: [{ code: "ABCD", publicId: "p-mine", title: "ختمتي", organizer: false, doneCount: 2, mine: [] }],
      khatmah_view: kstate() },
    storage: ACCOUNT
  });
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.click("#zk-launch-zad");
  await page.waitForFunction(() => document.querySelector('[data-khatmah-card="p-mine"]')?.textContent.includes("افتح الختمة"), null, { timeout: 5000 });
  assert.equal((await page.textContent('[data-khatmah-card="p-other"]')).trim(), "تصفّح الختمة");
  assert.match(await page.textContent(".mine-strip"), /ختمتي/, "«ختماتي» comes from the account");
  await page.click('[data-khatmah-card="p-mine"]');
  await page.waitForFunction(() => location.hash === "#ABCD", null, { timeout: 3000 });
  assert.equal(await page.$("#card-code"), null, "no code prompt");
  assert.deepEqual(errors, []);
  await context.close();
});

test("the reader opens on a phone without script errors", async () => {
  const { page, errors, context } = await appPage();
  await page.goto(BASE + "/quran-read/", { waitUntil: "load" });
  await page.waitForTimeout(1500);
  assert.deepEqual(errors, []);
  await context.close();
});

test("the collapsed player can move without opening and stays reachable after resizing", async t => {
  for (const [name, profile] of [["phone", PHONE], ["desktop", { viewport: { width: 1440, height: 900 } }]]) {
    await t.test(name, async () => {
      const { page, errors, context } = await appPage({ profile });
      try {
        await page.goto(BASE + "/quran-read/?page=9", { waitUntil: "load" });
        // Expose only the collapsed UI; no live recording is needed for this gesture.
        await page.evaluate(() => document.body.classList.add("player-on"));
        const fab = page.locator("#audioFab"), panel = page.locator("#audioPanel");
        const bounds = () => fab.boundingBox();
        const opened = () => panel.isVisible();
        const dragTo = async (x, y) => {
          const box = await bounds();
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.mouse.down();
          await page.mouse.move(x, y, { steps: 8 });
          await page.mouse.up();
        };
        assert.equal(await fab.evaluate(el => getComputedStyle(el).touchAction), "none");
        await dragTo(2, 2);
        assert.equal(await opened(), false, "dragging does not open the player");
        const topLeft = await bounds();
        assert.ok(topLeft.x >= 13.5 && topLeft.y >= 13.5, "control stays inside the top and left edges");
        const { width, height } = page.viewportSize();
        await dragTo(width - 2, height - 2);
        assert.equal(await opened(), false, "release near the other corner is still a drag");
        const bottomRight = await bounds();
        assert.ok(bottomRight.x + bottomRight.width <= width - 13.5);
        assert.ok(bottomRight.y + bottomRight.height <= height - 13.5);

        // Small finger movement is a tap, and expanding/collapsing keeps the position.
        const centerX = bottomRight.x + bottomRight.width / 2, centerY = bottomRight.y + bottomRight.height / 2;
        await page.mouse.move(centerX, centerY);
        await page.mouse.down();
        await page.mouse.move(centerX + 2, centerY + 1);
        await page.mouse.up();
        assert.equal(await opened(), true, "a tap with small movement opens the player");
        await page.locator("#collapsePlayer").click();
        assert.deepEqual(await bounds(), bottomRight, "the moved position survives opening the player");

        const resized = name === "phone" ? { width: 844, height: 390 } : { width: 390, height: 844 };
        await page.setViewportSize(resized);
        const afterResize = await bounds();
        assert.ok(afterResize.x >= 13.5 && afterResize.y >= 13.5);
        assert.ok(afterResize.x + afterResize.width <= resized.width - 13.5);
        assert.ok(afterResize.y + afterResize.height <= resized.height - 13.5);
        await fab.press("Enter");
        assert.equal(await opened(), true, "native keyboard activation remains available");
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    });
  }
});

test("reader tools avoid low-page taps and require a separate tap to open tafsir", async t => {
  const profiles = [
    ["phone", PHONE],
    ["landscape phone", { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true }],
    ["tablet", { viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true }],
    ["desktop", { viewport: { width: 1440, height: 900 } }]
  ];
  for (const [name, profile] of profiles) for (const theme of ["light", "dark"]) {
    await t.test(`${name} ${theme}`, async () => {
      const { page, errors, context } = await readerPage({ profile, theme });
      try {
        await page.goto(BASE + "/quran-read/?page=9");
        const root = page.locator('.page[data-page="9"]'), stage = root.locator(".page-stage");
        await root.locator(".word.end").first().waitFor();
        await page.waitForTimeout(300);
        await stage.evaluate(el => { el.scrollTop = el.scrollHeight; });
        const last = root.locator(".line:last-child .verse-segment").first();
        const toolbar = page.locator(".bottom");
        const tapGeometry = async () => {
          const box = await last.boundingBox(), position = { x: box.width / 2, y: box.height - 2 };
          return { position, point: { x: box.x + position.x, y: box.y + position.y }, before: await toolbar.evaluate(el => ({ top: el.offsetTop, height: el.offsetHeight })) };
        };
        let geometry = await tapGeometry();
        // Neutral sample text leaves extra space on a tall phone. Confirm
        // that it keeps the bottom dock, then use a shorter portrait viewport
        // to exercise an actual collision without changing the page layout.
        if (name === "phone" && geometry.point.y < geometry.before.top - 8) {
          await last.tap({ position: geometry.position });
          assert.equal(await page.locator("body.reader-tools-top").count(), 0, "a clear last row keeps the bottom dock");
          assert.equal(await page.locator(".backdrop,body.player-on").count(), 0);
          await last.tap({ position: geometry.position });
          await page.setViewportSize({ width: profile.viewport.width, height: 640 });
          await page.waitForTimeout(300);
          await stage.evaluate(el => { el.scrollTop = el.scrollHeight; });
          geometry = await tapGeometry();
        }
        // The one-row landscape dock is short enough that the last row clears
        // it once the page is scrolled to the end. Confirm that, then scroll
        // the row down under the dock to exercise an actual collision.
        if (name === "landscape phone" && geometry.point.y < geometry.before.top - 8) {
          await last.tap({ position: geometry.position });
          assert.equal(await page.locator("body.reader-tools-top").count(), 0, "a clear last row keeps the bottom dock");
          await last.tap({ position: geometry.position });
          const shift = geometry.before.top + geometry.before.height / 2 - geometry.point.y;
          await stage.evaluate((el, d) => { el.scrollTop -= d; }, shift);
          await page.waitForTimeout(150);
          geometry = await tapGeometry();
        }
        const { position, point, before } = geometry;
        assert.ok(point.y >= before.top - 8, "fixture taps a line inside the actual bottom toolbar area");
        const scrollBefore = await stage.evaluate(el => el.scrollTop);
        if (profile.hasTouch) await last.tap({ position }); else await last.click({ position });
        await page.waitForTimeout(220);
        assert.equal(await page.locator("body.reader-tools-top").count(), 1, "low taps put the tools at the top");
        /* الظهور انتقال CSS؛ WebKit في CI قد يتأخر عن ‎220ms‎، فيُنتظر انتهاؤه بدل فحص لحظة ثابتة. */
        await page.waitForFunction(() => Number(getComputedStyle(document.querySelector(".bottom")).opacity) > .99, null, { timeout: 2000 }).catch(() => {});
        const toolsStyle = await toolbar.evaluate(el => ({ opacity: getComputedStyle(el).opacity, pointerEvents: getComputedStyle(el).pointerEvents }));
        assert.ok(Number(toolsStyle.opacity) > .99, "the relocated tools finish appearing");
        assert.notEqual(toolsStyle.pointerEvents, "none", "the relocated tools accept the next deliberate touch");
        const toolsBox = await toolbar.boundingBox(), headerBox = await page.locator(".topbar").boundingBox();
        assert.ok(toolsBox.y >= headerBox.y + headerBox.height + 3, "tools clear the header");
        assert.ok(toolsBox.y + toolsBox.height < point.y - 8, "tools clear the selecting finger and text");
        assert.ok(await root.locator(`[data-ayah="${lastLineVerse(9).key}"].selected`).count());
        assert.equal(await page.locator(".backdrop").count(), 0, "selecting does not open tafsir");
        assert.equal(await page.locator("body.player-on").count(), 0, "selecting does not open the player");
        assert.equal(await root.locator(".page-bookmark").count(), 0, "selecting does not add a bookmark");
        assert.equal(await stage.evaluate(el => el.scrollTop), scrollBefore, "selection keeps the reading position");

        // Clear the selection, then select a high row with a fresh gesture.
        if (profile.hasTouch) await last.tap({ position }); else await last.click({ position });
        await stage.evaluate(el => { el.scrollTop = 0; });
        const first = root.locator(".line:first-child .verse-segment").first();
        if (profile.hasTouch) await first.tap(); else await first.click();
        assert.equal(await page.locator("body.reader-tools-top").count(), 0, "high taps retain the bottom tools");
        if (profile.hasTouch) await page.locator("#tafsirBtn").tap(); else await page.locator("#tafsirBtn").click();
        await page.locator(".backdrop").waitFor({ state: "visible" });
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    });
  }
});

/* في الوضع الأفقي تكون الصفحة أطول من الشاشة. الآية التي يفتحها رابط أو علامة أو
   فهرس يجب أن تظهر، لا أن تبقى تحت حافة الشاشة، والأدوات الأربع في صف واحد. */
test("a linked verse is scrolled into view on a rotated phone, with the four tools in one row", async t => {
  for (const [width, height] of [[852, 393], [780, 360]]) await t.test(`${width}×${height}`, async () => {
    const { page, errors, context } = await readerPage({
      profile: { viewport: { width, height }, isMobile: true, hasTouch: true }
    });
    try {
      // The verse that opens the last line of page 9.
      const target = lastLineVerse(9);
      await page.goto(BASE + `/quran-read/${target.surah}/?ayah=${target.ayah}`);
      const verse = page.locator('.page[data-page="9"] .verse-segment.selected').first();
      await verse.waitFor();
      await page.waitForTimeout(600);
      const layout = await verse.evaluate(el => {
        const r = el.getBoundingClientRect(), stage = el.closest(".page-stage");
        const top = document.querySelector(".topbar").getBoundingClientRect().bottom;
        const dock = document.querySelector(".bottom");
        const tools = [...dock.querySelectorAll(".tool")].filter(b => b.offsetParent).map(b => Math.round(b.getBoundingClientRect().top));
        return { scrolls: stage.classList.contains("scrolls"), top: r.top, bottom: r.bottom, limitTop: top, limitBottom: Math.round(dock.getBoundingClientRect().top), tools, toolsTop: document.body.classList.contains("reader-tools-top") };
      });
      assert.ok(layout.scrolls, "the page is taller than the screen");
      assert.ok(layout.top >= layout.limitTop - 1 && layout.bottom <= layout.limitBottom + 1,
        `verse at ${Math.round(layout.top)}–${Math.round(layout.bottom)} is outside ${Math.round(layout.limitTop)}–${layout.limitBottom}`);
      assert.equal(layout.toolsTop, false, "a verse in view leaves the tools at the bottom");
      assert.equal(new Set(layout.tools).size, 1, `tools share one row: ${layout.tools}`);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
});

test("Quran text and verse numbers stay readable when a phone or tablet rotates", async t => {
  for (const [width, height] of [[390, 844], [768, 1024], [834, 1194], [1024, 1366]]) {
    for (const theme of ["light", "dark"]) await t.test(`${width}×${height} ${theme}`, async () => {
      const { page, errors, context } = await readerPage({
        profile: { viewport: { width, height }, isMobile: true, hasTouch: true },
        theme
      });
      const measure = () => page.locator('.page[data-page="9"]').evaluate(root => {
        const stage = root.querySelector(".page-stage"), bounds = stage.getBoundingClientRect();
        const lines = [...root.querySelectorAll(".line-inner")], host = root.querySelector(".mushaf");
        const columnWidth = host.getBoundingClientRect().width;
        const contrast = (foreground, background) => {
          const luminance = color => {
            const [r, g, b] = color.match(/[\d.]+/g).slice(0, 3).map(x => {
              const c = Number(x) / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
            });
            return .2126 * r + .7152 * g + .0722 * b;
          };
          const a = luminance(foreground), b = luminance(background);
          return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
        };
        const background = getComputedStyle(root).backgroundColor;
        return {
          fontSize: parseFloat(getComputedStyle(lines[0]).fontSize),
          columnWidth,
          widthFit: getComputedStyle(host).getPropertyValue("--mushaf-fit-width").trim() === "1",
          widthUsed: Math.max(...lines.map(line => line.getBoundingClientRect().width)) / columnWidth,
          gap: parseFloat(getComputedStyle(host).rowGap),
          edgePadding: [host.style.paddingTop, host.style.paddingBottom],
          stageHeight: stage.clientHeight,
          headingTop: root.querySelector(".page-meta").getBoundingClientRect().top,
          footerTop: root.querySelector(".page-footer").getBoundingClientRect().top,
          stageBottom: bounds.bottom,
          scrolls: stage.classList.contains("scrolls"),
          scrollTop: stage.scrollTop,
          fitsWidth: lines.every(line => {
            const r = line.getBoundingClientRect();return r.left >= bounds.left - 1 && r.right <= bounds.right + 1;
          }),
          fits: !stage.classList.contains("scrolls") && lines.every(line => {
            const r = line.getBoundingClientRect();
            return r.left >= bounds.left - 1 && r.right <= bounds.right + 1 && r.top >= bounds.top - 1 && r.bottom <= bounds.bottom + 1;
          }),
          textContrast: contrast(getComputedStyle(root.querySelector(".word:not(.end)")).color, background),
          numberContrast: contrast(getComputedStyle(root.querySelector(".word.end")).color, background),
          labelContrast: Math.min(...[...root.querySelectorAll(".page-meta-link,.page-no")].map(el => contrast(getComputedStyle(el).color, background))),
          labelsStayInMargins: [...root.querySelectorAll(".page-meta-link,.page-no")].every(el => {
            const r = el.getBoundingClientRect(), margin = el.closest(".page-meta,.page-footer").getBoundingClientRect();
            return r.top >= margin.top - 1 && r.bottom <= margin.bottom + 1 && r.left >= margin.left - 1 && r.right <= margin.right + 1;
          })
        };
      });
      try {
        await page.goto(BASE + "/quran-read/?page=9");
        await page.locator('.page[data-page="9"] .word.end').first().waitFor();
        await page.waitForTimeout(300);
        const portrait = await measure();
        assert.ok(!portrait.widthFit, "portrait retains the complete-page fitting mode");
        assert.ok(portrait.fits, "all fifteen lines fit the portrait reading area");
        assert.ok(portrait.textContrast >= 7, "Quran text has strong contrast");
        assert.ok(portrait.numberContrast >= 4.5, "verse numbers remain legible in either theme");
        assert.ok(portrait.labelContrast >= 7, "surah, juz and page labels have strong contrast");
        assert.ok(portrait.labelsStayInMargins, "larger labels stay inside the existing page margins");
        assert.ok(portrait.columnWidth > width * .9, "portrait reading uses the available width");
        await page.setViewportSize({ width: height, height: width });
        // ينتظر إعادة الضبط نفسها لا مدة ثابتة (هنا وعند العودة إلى العمودي): WebKit يعيد الضبط بعد Chromium بقليل.
        await page.waitForFunction(size => parseFloat(getComputedStyle(document.querySelector('.page[data-page="9"] .line-inner')).fontSize) > size * 1.3, portrait.fontSize, { timeout: 5000 }).catch(() => {});
        await page.waitForTimeout(300);
        const landscape = await measure();
        assert.ok(landscape.widthFit, "touch landscape activates width fitting");
        assert.ok(landscape.columnWidth >= height - 33, "landscape uses the screen width with small side margins");
        assert.ok(landscape.widthUsed >= .97 && landscape.widthUsed <= 1.01, "the longest Quran line fills its column");
        assert.ok(landscape.fontSize > portrait.fontSize * 1.3, "landscape makes the text noticeably larger");
        assert.ok(landscape.scrolls, "the enlarged landscape page scrolls vertically");
        assert.ok(landscape.stageHeight >= width - 1, "scrolling uses the full screen height");
        assert.ok(landscape.footerTop >= landscape.stageBottom, "the footer follows the page instead of staying on screen");
        assert.ok(landscape.gap >= 6, "short reading areas keep space between rows");
        assert.ok(landscape.fitsWidth, "rotation never clips the sides of a line");
        assert.ok(landscape.labelsStayInMargins, "landscape keeps the labels inside their scrolling margins");
        if (landscape.scrolls) {
          assert.ok(await page.locator('.page[data-page="9"] .page-stage').evaluate(stage => {
            stage.scrollTop = 70;
            const header = stage.querySelector(".page-meta").getBoundingClientRect(), bounds = stage.getBoundingClientRect();
            return header.bottom <= bounds.top + 1;
          }), "the heading scrolls away to free the top of the reading area");
          assert.ok(await page.locator('.page[data-page="9"] .page-stage').evaluate(stage => {
            stage.scrollTop = stage.scrollHeight;
            const last = stage.querySelector(".line:last-child .line-inner").getBoundingClientRect(), bounds = stage.getBoundingClientRect();
            const footer = stage.querySelector(".page-footer").getBoundingClientRect();
            return last.top >= bounds.top - 1 && last.bottom <= footer.top + 1 && footer.bottom <= bounds.bottom + 1;
          }), "the last row and page number are reachable together at the end of scrolling");
        } else assert.ok(landscape.fits, "the complete page fits when the height permits it");
        await page.setViewportSize({ width, height });
        await page.waitForFunction(() => !document.querySelector('.page[data-page="9"] .mushaf').style.paddingTop, null, { timeout: 5000 }).catch(() => {});
        await page.waitForTimeout(300);
        const restored = await measure();
        assert.ok(!restored.widthFit, "portrait leaves width fitting");
        assert.deepEqual(restored.edgePadding, ["", ""], "portrait clears the enlarged ink padding");
        assert.ok(restored.fits, "returning to portrait preserves the complete page");
        assert.equal(restored.scrollTop, 0, "portrait has no leftover scroll offset");
        assert.ok(Math.abs(restored.fontSize - portrait.fontSize) < .1, "rotation does not accumulate text shrinkage");
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    });
  }
});

test("the Quran index resumes the saved page and shares a direct juz link", async () => {
  const { surahs } = JSON.parse(readFileSync(path.join(root, "src/discovery/catalog.json"), "utf8"));
  const chapters = surahs.map(s => ({ id: s.n, name_arabic: s.name, verses_count: s.verses, pages: [1, 604] }));
  const { page, errors, context } = await appPage({
    storage: {
      "zad:qcf4:meta-v1": JSON.stringify({ chapters }),
      "zad:qcf4:last-position": JSON.stringify({ page: 45, savedAt: 1 }),
      "zad:qcf4:last-surface-v1": JSON.stringify({ surface: "reader", page: 45 })
    }
  });
  try {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async ({ url }) => { window.sharedJuzUrl = url; }
      });
    });
    await page.goto(BASE + "/quran-read/");
    await page.locator('.quran-index[data-home-mode="1"]').waitFor();
    await page.locator('.page[data-page="45"][data-loaded="1"]').waitFor({ state: "attached" });
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("zad:qcf4:last-position")).savedAt), 1);
    await page.locator('[data-hub-action="resume"]').click();
    assert.equal(new URL(page.url()).searchParams.get("page"), "45");
    await page.reload();
    await page.locator('.page[data-page="45"][data-loaded="1"]').waitFor({ state: "attached" });
    assert.equal(await page.locator('.quran-index[data-home-mode="1"]').count(), 0);

    await page.goto(BASE + "/juz/8/");
    await page.locator("#openReader").click();
    await page.locator('.page[data-page="142"][data-loaded="1"]').waitFor({ state: "attached" });
    assert.equal(new URL(page.url()).pathname, "/quran-read/");
    assert.equal(new URL(page.url()).searchParams.get("juz"), "8");

    await page.goto(BASE + "/juz/8/?code=AB12");
    await page.waitForURL(BASE + "/quran-read/?juz=8&code=AB12");
    await page.locator('.page[data-page="142"][data-loaded="1"]').waitFor({ state: "attached" });

    await page.goto(BASE + "/quran-read/");
    const index = page.locator('.quran-index[data-home-mode="1"]');
    await index.getByRole("button", { name: "الأجزاء", exact: true }).click();
    await index.getByRole("button", { name: "مشاركة الجزء ١٥", exact: true }).click();
    const shared = await page.evaluate(() => window.sharedJuzUrl);
    assert.equal(shared, BASE + "/quran-read/?juz=15");
    await page.goto(shared);
    await page.locator('.page[data-page="282"][data-loaded="1"]').waitFor({ state: "attached" });
    assert.equal(await index.count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("surah play buttons in both Quran indexes open the mushaf player", async t => {
  for (const [device, profile] of [["phone", PHONE], ["desktop", { viewport: { width: 1440, height: 900 } }]]) {
    for (const home of [true, false]) {
      await t.test(`${device} ${home ? "home index" : "reader index"}`, async () => {
        const { page, errors, context } = await readerPage({ profile });
        try {
          await page.addInitScript(() => {
            localStorage.setItem("zad:qcf4:qari", JSON.stringify({ id: "Ayman_Sowaid_64kbps" }));
            localStorage.setItem("zad:qcf4:last-position", JSON.stringify({ page: 45 }));
            // Exercise the real player state without loading a live recording.
            const paused = new WeakMap();
            Object.defineProperty(HTMLMediaElement.prototype, "paused", { get() { return paused.get(this) !== false; } });
            HTMLMediaElement.prototype.play = async function () { paused.set(this, false); };
            HTMLMediaElement.prototype.pause = function () { paused.set(this, true); };
          });
          await page.goto(BASE + (home ? "/quran-read/" : "/quran-read/?page=45"));
          await page.locator('.page[data-page="45"][data-loaded="1"]').waitFor({ state: "attached" });
          if (!home) await page.locator('.page[data-page="45"] [data-index-tab="s"]').click();
          const index = page.locator(`.quran-index[data-home-mode="${home ? 1 : 0}"]`);
          await index.getByRole("button", { name: "تشغيل سورة الفاتحة", exact: true }).click();
          await page.locator("body.player-on.player-expanded").waitFor({ state: "attached" });
          await page.waitForFunction(() => !document.getElementById("audio").paused);
          assert.equal(await page.locator(".quran-index, .zad-listen").count(), 0);
          assert.equal(await page.locator("#audioPanel").isVisible(), true);
          assert.match(await page.locator("#audioNow").textContent(), /الفاتحة/);
          assert.match(await page.locator("#audio").getAttribute("src"), /Ayman_Sowaid_64kbps\/001001\.mp3$/);
          assert.equal(new URL(page.url()).pathname, "/quran-read/");
          assert.equal(new URL(page.url()).searchParams.get("page"), "1");
          assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("zad:qcf4:last-surface-v1")).surface), "reader");
          assert.deepEqual(errors, []);
        } finally {
          await context.close();
        }
      });
    }
  }
});

test("one reading mark moves between pages and the index keeps five recent visits", async t => {
  const { surahs } = JSON.parse(readFileSync(path.join(root, "src/discovery/catalog.json"), "utf8"));
  const chapters = surahs.map(s => ({ id: s.n, name_arabic: s.name, verses_count: s.verses, pages: [1, 604] }));
  for (const [label, profile, theme] of [
    ["phone", PHONE, "light"],
    ["tablet", { viewport: { width: 1024, height: 1366 }, isMobile: true, hasTouch: true }, "dark"],
    ["desktop", { viewport: { width: 1440, height: 900 } }, "light"]
  ]) await t.test(label, async () => {
    const { page, errors, context } = await appPage({ profile });
    const oldAyahs = JSON.stringify([{ page: 8, verse: "2:50", savedAt: 1 }]);
    await context.addInitScript(({ chapters, theme, oldAyahs }) => {
      if (sessionStorage.getItem("bookmark-test-seeded")) return;
      localStorage.setItem("zad:qcf4:meta-v1", JSON.stringify({ chapters }));
      localStorage.setItem("zad:qcf4:theme", theme);
      localStorage.setItem("zad:qcf4:page-bookmarks", JSON.stringify([{ page: 7, savedAt: 1 }, { page: 8, savedAt: 2 }]));
      localStorage.setItem("zad:qcf4:last-position", JSON.stringify({ page: 15, savedAt: 1 }));
      localStorage.setItem("zad:qcf4:recent-visits", JSON.stringify([14, 13, 12, 11, 10, 5].map(page => ({ page, savedAt: 1 }))));
      localStorage.setItem("zad:qcf4:search-v1", JSON.stringify([{ key: "2:60", s: 2, a: 60, page: 10, text: "آية للقراءة" }]));
      localStorage.setItem("zad:qcf4:ayah-bookmarks", oldAyahs);
      localStorage.setItem("zad:qcf4:bookmarks", oldAyahs);
      sessionStorage.setItem("bookmark-test-seeded", "1");
    }, { chapters, theme, oldAyahs });
    const currentVerse = n => page.locator(`.page[data-page="${n}"] .verse-segment`).first();
    const ribbon = n => page.locator(`.page[data-page="${n}"] .page-bookmark`);
    const storedPages = () => page.evaluate(() => JSON.parse(localStorage.getItem("zad:qcf4:page-bookmarks")).map(x => x.page));
    /* زر العلامة يعرض القراءة والحفظ والمراجعة؛ الاختبار على علامة القراءة */
    const setMark = async () => { await page.locator("#bookmarkBtn").click(); await page.locator('.mk-row[data-kind="read"]').click(); };
    const showReaderTools = async n => {
      if (await page.locator("body").evaluate(el => el.classList.contains("hidden-tools")))
        await page.locator(`.page[data-page="${n}"] .page-footer`).click({ position: { x: 6, y: 6 } });   // طرف التذييل؛ رقم الصفحة في وسطه يفتح «تصفّح الصفحات»
    };
    try {
      await page.goto(BASE + "/quran-read/?page=9");
      await currentVerse(9).waitFor();
      assert.deepEqual(await storedPages(), [8], "the newest previous mark is kept when upgrading an older list");
      assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("zad:qcf4:recent-visits")).map(x => x.page)), [15, 14, 13, 12, 11]);
      await showReaderTools(9);
      await setMark();
      await ribbon(9).waitFor();
      assert.equal(await page.locator("#bookmarkBtn").getAttribute("aria-pressed"), "true");
      assert.ok(await page.locator("#bookmarkBtn").evaluate(btn => {
        const color = getComputedStyle(btn).color, [r, g, b] = color.match(/\d+/g).map(Number);
        return r > g * 1.3 && r > b * 1.3 && getComputedStyle(btn.querySelector("svg")).fill === color;
      }), "the saved mark icon is filled red in either theme");
      assert.deepEqual(await storedPages(), [9], "saving a page replaces the previous mark");
      assert.equal(await ribbon(8).count(), 0);
      assert.equal(await page.locator(".page-bookmark").count(), 1);
      assert.equal(await page.locator("[data-save]").count(), 0, "no second save menu");
      const fits = await ribbon(9).evaluate(pin => {
        const r = pin.getBoundingClientRect(), firstLine = pin.closest(".page").querySelector(".line").getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= firstLine.top;
      });
      assert.ok(fits, "ribbon stays above the Quran text within the viewport");
      /* الصفحة الهادئة: صف أدوات واحد (التفسير، الاستماع، العلامة)، و«الانتقال إلى العلامة» في قائمة المصحف. */
      const shortcutsFit = await page.evaluate(() => {
        const rect = id => document.getElementById(id).getBoundingClientRect();
        const r = rect("bookmarkBtn"), btn = document.getElementById("bookmarkBtn");
        return Math.abs(r.top - rect("tafsirBtn").top) < 2 && Math.abs(r.top - rect("listenBtn").top) < 2
          && r.left >= 0 && r.right <= innerWidth && r.height >= 40 && r.bottom <= innerHeight + 1 && btn.scrollWidth <= btn.clientWidth;
      });
      assert.ok(shortcutsFit, "the mark button shares one row with tafsir and listening");
      assert.equal(await page.locator(".top-actions #readerSearchBtn").count(), 1);
      assert.equal(await page.locator(".reader-shortcuts #bookmarkBtn").count(), 1);
      assert.equal(await page.locator("#desktopNextBtn").isVisible(), !profile.hasTouch, "desktop keeps arrow navigation; touch readers use swipes");
      assert.equal(await page.locator("#prevBtn").isVisible(), false);
      assert.equal(await page.locator("#nextBtn").isVisible(), false);

      if (profile.hasTouch) {
        const area = await page.locator('.page[data-page="9"] .page-stage').boundingBox();
        const y = area.y + area.height * .4;
        await page.mouse.move(area.x + area.width * .2, y);
        await page.mouse.down();
        await page.mouse.move(area.x + area.width * .8, y, { steps: 8 });
        await page.mouse.up();
      } else await page.locator("#desktopNextBtn").click();
      await page.waitForURL(BASE + "/quran-read/?page=10");
      await currentVerse(10).waitFor();
      await showReaderTools(10);
      assert.equal(await ribbon(10).count(), 0);
      assert.equal(await page.locator("#bookmarkBtn").getAttribute("aria-pressed"), "false");
      await page.locator("#readerMenuBtn").click();
      await page.getByRole("button", { name: "الانتقال إلى العلامة", exact: true }).click();
      await page.waitForURL(BASE + "/quran-read/?page=9");
      await ribbon(9).waitFor();
      assert.equal(await page.locator(".backdrop").count(), 0, "jump opens the saved page directly");
      assert.equal(await page.locator("#bookmarkBtn").getAttribute("aria-pressed"), "true");

      await page.locator("#readerSearchBtn").click();
      await page.getByRole("searchbox", { name: "البحث في القرآن", exact: true }).fill("آية");
      await page.locator(".quran-search-result").click();
      await page.waitForURL(BASE + "/quran-read/?page=10");
      await showReaderTools(10);
      await page.evaluate(() => document.getElementById("readerMenuBtn").click());
      await page.locator("#jumpBookmarkBtn").click();
      await page.waitForURL(BASE + "/quran-read/?page=9");
      await page.reload();
      await ribbon(9).waitFor();
      await showReaderTools(9);
      await setMark();   // علامة القراءة على هذه الصفحة: الضغط يزيلها
      assert.equal(await ribbon(9).count(), 0);
      assert.deepEqual(await storedPages(), []);

      await setMark();
      await page.goto(BASE + "/quran-read/?page=10");
      await currentVerse(10).waitFor();
      await showReaderTools(10);
      await setMark();
      assert.deepEqual(await storedPages(), [10]);
      assert.equal(await ribbon(9).count(), 0, "moving the mark clears its previous ribbon");
      await page.goto(BASE + "/quran-read/?page=9");
      await currentVerse(9).waitFor();
      await showReaderTools(9);
      assert.equal(await page.locator("#bookmarkBtn").getAttribute("aria-pressed"), "false");
      await page.evaluate(() => document.getElementById("readerMenuBtn").click());
      await page.locator("#jumpBookmarkBtn").click();
      await page.waitForURL(BASE + "/quran-read/?page=10");
      await ribbon(10).waitFor();
      await page.goto(BASE + "/quran-read/?page=9");
      await currentVerse(9).waitFor();
      await showReaderTools(9);
      await setMark();
      assert.deepEqual(await storedPages(), [9]);
      assert.equal(await ribbon(10).count(), 0);
      await page.locator("#quranHomeBtn").click();
      assert.deepEqual(await page.locator(".quran-index-tab").allTextContents(), ["السور", "الأجزاء", "الانتقال إلى"]);
      assert.equal(await page.locator("#quranSurahList .quran-index-row").count(), 114);
      assert.equal(await page.locator("#quranSurahList .quran-index-juz-sep").count(), 0);
      assert.doesNotMatch(await page.locator("#quranSurahList").innerText(), /الجزء/);
      await page.locator('.quran-index-tab[data-tab="j"]').click();
      assert.equal(await page.locator("#quranJuzList .juz-accordion").count(), 30);
      await page.locator('.quran-index-tab[data-tab="m"]').click();
      await page.locator("#quranBookmarkList .ref-pages .quran-bookmark-row").first().waitFor();
      assert.deepEqual(await page.locator("#quranBookmarkList h4").allTextContents(), ["آخر الزيارات", "العلامات"]);
      assert.equal(await page.locator("#quranBookmarkList .ref-recent .quran-bookmark-row").count(), 5);
      assert.equal(await page.locator("#quranBookmarkList .ref-pages .quran-bookmark-row").count(), 1);
      assert.equal(await page.locator(".ref-ayahs,[data-ayah-open]").count(), 0);
      await page.getByRole("button", { name: "إزالة علامة القراءة من الصفحة ٩", exact: true }).click();
      assert.deepEqual(await storedPages(), []);
      assert.equal(await ribbon(9).count(), 0, "index deletion updates the rendered page");
      assert.equal(await page.locator("#bookmarkBtn").getAttribute("aria-pressed"), "false");
      await page.locator('[data-hub-action="resume"]').click();
      await showReaderTools(9);
      await page.evaluate(() => document.getElementById("readerMenuBtn").click());
      await page.locator("#jumpBookmarkBtn").click();
      assert.equal(new URL(page.url()).searchParams.get("page"), "9");
      assert.deepEqual(await storedPages(), [], "older marks never return after the single mark is removed");
      assert.match(await page.locator("#toast").innerText(), /أضف علامة/);
      assert.deepEqual(await page.evaluate(() => [
        localStorage.getItem("zad:qcf4:ayah-bookmarks"),
        localStorage.getItem("zad:qcf4:bookmarks"),
        localStorage.getItem("zad:qcf4:reading-mark-v1")
      ]), [oldAyahs, oldAyahs, null], "old ayah data preserved; no second bookmark model");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
});

test("a member's khatmah tab opens from the saved state before the server answers", async () => {
  const state = kstate({ juz: i => ({ status: i < 7 ? "done" : "free", ownerId: i < 7 ? "org" : null }) });
  const { page, errors, context } = await appPage({
    storage: { ...ACCOUNT, "zad:last": "ABCD", "zad:khatmah-state-v2": JSON.stringify({ code: "ABCD", who: "u-me", state }) }
  });
  /* الخادم لا يجيب أبدًا: ما يظهر إنما هو من الحالة المحفوظة. */
  await context.route(/\/rpc\/khatmah_view/, () => {});
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.click("#zk-launch-zad");
  await page.waitForFunction(() => document.querySelectorAll("#app .cell").length >= 30, null, { timeout: 3000 });
  assert.ok(await page.$(".myjuz"), "the member's card is drawn from the saved state");
  assert.deepEqual(errors, []);
  await context.close();
});

test("another account on the same device does not inherit the previous account's active khatmah", async () => {
  const { page, errors, context } = await appPage({
    storage: { ...ACCOUNT, "zad:last": "ABCD", "zad:khatmah-state-v2": JSON.stringify({ code: "ABCD", who: "u-old", state: kstate() }) },
    rpc: { khatmah_view: kstate({ me: null }), khatmah_mine: [], list_active_khatmahs: [], account_pull: { now: "2026-12-01T00:00:00Z", items: [] }, account_push: { ok: true, items: [] } }
  });
  await page.goto(BASE + "/", { waitUntil: "load" });
  /* ما حُفظ قبل حفظ صاحبه: تُصحّحه «ختماتي» من الخادم، فلا يُفتح بعدها */
  await page.click("#zk-launch-zad");
  await page.waitForFunction(() => !localStorage.getItem("zad:last"), null, { timeout: 5000 });
  /* وما حُفظ مع صاحبه لا يُفتح لغيره، ولو قبل أن يجيب الخادم (فتح جديد للتطبيق) */
  await page.evaluate(() => { sessionStorage.clear(); localStorage.setItem("zad:last", "ABCD"); localStorage.setItem("zad:last-owner", "u-old"); });
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.click("#zk-launch-zad");
  await page.waitForTimeout(800);
  assert.equal(await page.locator("#app .cell").count(), 0, "the khatmahs page, not the other account's khatmah");
  assert.deepEqual(errors, []);
  await context.close();
});

/* التفاعل الموحّد: زر يتصل بالخادم يُظهر الانتظار ويتعطّل حتى يرجع الرد، ولا يُرسل مرتين. */
test("a khatmah button waits for the server with a spinner and cannot be pressed twice", async () => {
  const { page, errors, context } = await appPage({
    storage: { ...ACCOUNT, "zad:last": "ABCD" },
    rpc: { khatmah_view: kstate(), list_active_khatmahs: [], khatmah_mine: [], my_channel: { channel: "telegram" } }
  });
  let claims = 0, answer;
  await context.route(/\/rpc\/khatmah_take/, route => { claims++; answer = () => route.fulfill(json({ ok: true })); });
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.click("#zk-launch-zad");
  await page.waitForFunction(() => document.querySelectorAll("#app .cell").length >= 30, null, { timeout: 3000 });
  await page.click('#app .cell[data-i="4"]');
  const take = page.locator('[data-act="take"]');
  await take.click();
  await page.waitForFunction(() => document.querySelector('[data-act="take"]')?.getAttribute("aria-busy") === "true");
  assert.equal(await take.evaluate(b => b.disabled && b.classList.contains("zk-wait")), true, "the button waits for the server");
  await take.click({ force: true });
  assert.equal(claims, 1, "a waiting button is not sent twice");
  answer();
  await page.waitForFunction(() => !document.querySelector('[data-act="take"][aria-busy]'));
  assert.deepEqual(errors, []);
  await context.close();
});

/* الزائر يرى الختمة كاملة دون أي فعل، وشريط «انضم إلى الختمة». والجزء المتاح يدعوه إلى الانضمام،
   والضغط يفتح شاشة الدخول بعنوان الختمة، ويُحفظ ما أراده (والجزء) ليُكمَل بعد الدخول. */
test("a visitor sees the khatmah, a join bar, and joining starts with signing in under the khatmah's title", async () => {
  const { page, errors, context } = await appPage({ rpc: { khatmah_view: kstate({ me: null }), list_active_khatmahs: [] } });
  await page.goto(BASE + "/#ABCD", { waitUntil: "load" });
  await page.waitForFunction(() => document.querySelectorAll("#app .cell").length >= 30, null, { timeout: 5000 });
  assert.equal(await page.$(".myjuz"), null, "no member card for a visitor");
  assert.ok(await page.isVisible("#btn-k-join"), "the join bar shows");
  await page.click('#app .cell[data-i="2"]');
  assert.equal(await page.$('[data-act="take"]'), null, "a visitor cannot take a part");
  await page.click("#s-join");
  await page.waitForSelector("#zc-tg");
  assert.equal(await page.textContent("#zc-title"), "ختمتي");
  assert.match(await page.textContent(".zc-sub"), /لتنضم إلى الختمة/);
  const intent = await page.evaluate(() => JSON.parse(localStorage.getItem("zad:khatmah-intent")));
  assert.deepEqual([intent.action, intent.code, intent.juz], ["join", "ABCD", 2]);
  await page.click("#zc-back");
  assert.equal(await page.evaluate(() => localStorage.getItem("zad:khatmah-intent")), null, "closing cancels what was wanted");
  assert.deepEqual(errors, []);
  await context.close();
});

/* صاحب حساب بلا قناة تذكير يُسأل عنها قبل الانضمام، وحين تكون له قناة ينضم بضغطة ويُفتح له
   الجزء الذي اختاره. */
test("a signed-in visitor picks a reminder channel if needed, then joins in one tap and gets the part chosen", async () => {
  let channel = null, joined = false;
  const { page, errors, context } = await appPage({ storage: ACCOUNT, rpc: { list_active_khatmahs: [], khatmah_mine: [] } });
  await context.route(/\/rpc\/khatmah_view/, route => route.fulfill(json(kstate({ me: joined ? "me" : null }))));
  await context.route(/\/rpc\/my_channel/, route => route.fulfill(json({ channel, telegram: !!channel, devices: 0, notify_via: "auto" })));
  await context.route(/\/rpc\/khatmah_join/, route => { joined = true; route.fulfill(json({ ok: true, id: "me", joined: true })); });
  await page.goto(BASE + "/#ABCD", { waitUntil: "load" });
  await page.waitForSelector("#btn-k-join");
  assert.equal(await page.$("#btn-k-signin"), null, "a signed-in visitor is not offered to sign in");
  await page.click('#app .cell[data-i="5"]');
  await page.click("#s-join");
  await page.waitForSelector("#zc-g-tg");
  assert.match(await page.textContent("#zc-body"), /كيف يصلك التذكير/);
  assert.equal(joined, false, "no joining without a channel");
  await page.click("#zc-back");
  channel = "telegram";
  await page.waitForTimeout(800);
  await page.click('#app .cell[data-i="5"]');
  await page.click("#s-join");
  await page.waitForSelector('[data-act="take"]', { timeout: 5000 });
  assert.equal(joined, true);
  assert.match(await page.textContent(".sheet h3"), /٦/, "the part chosen before joining opens");
  assert.equal(await page.$("#btn-k-join"), null, "the join bar is gone");
  assert.deepEqual(errors, []);
  await context.close();
});

/* الانتقال بلا خطوات: جهاز كان يدخل الختمة باسمه ينال حساب صاحبه في الخلفية، فتظهر الختمة بعضويته
   مباشرة، ولا يُطلب منه شيء (ولا بياناته لمجرد إيجاد عضويته). ويُحاوَل مرة واحدة للجهاز. */
test("a device that used to sign in by name gets its owner's account quietly and opens as a member", async () => {
  const { page, errors, context } = await appPage({
    storage: { "zad:device": "dev-old", "zad:viewer:ABCD": JSON.stringify({ id: "me", name: "أنا" }), "zad:last": "ABCD" },
    rpc: { list_active_khatmahs: [], khatmah_mine: [], my_channel: { channel: "telegram" }, account_pull: { now: "2026-12-01T00:00:00Z", items: [] }, account_push: { ok: true, items: [] } }
  });
  let legacy = 0;
  await context.route(/\/functions\/v1\/telegram-idp\/legacy/, route => { legacy++; route.fulfill(json({ ok: true, id_token: "h.p.s" })); });
  await context.route(/\/auth\/v1\/token/, route => route.fulfill(json({ access_token: "access", refresh_token: "refresh", expires_in: 3600, user: { id: "u-me" } })));
  await context.route(/\/rpc\/account_me/, route => route.fulfill(json({ complete: false, name: "", providers: ["custom:zad-telegram"] })));
  await context.route(/\/rpc\/khatmah_view/, route => route.fulfill(json(kstate({ me: route.request().headers().authorization === "Bearer access" ? "me" : null }))));
  await page.goto(BASE + "/#ABCD", { waitUntil: "load" });
  await page.waitForSelector(".myjuz", { timeout: 8000 });
  assert.equal(legacy, 1);
  assert.equal(await page.$("#btn-k-join, #btn-k-signin"), null, "no join bar for the member");
  assert.equal(await page.isVisible("#zc-screen"), false, "no account screen, no details form");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("zad:account")).refresh_token), "refresh");
  assert.equal(await page.evaluate(() => localStorage.getItem("zad:legacy-account")), "1", "tried once for this device");
  assert.match(await page.textContent("#toast"), /صار لك حساب/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("a device signed in to an account stays signed out after leaving it: no quiet sign-in by an old name on it", async () => {
  const session = JSON.stringify({ access_token: "access", refresh_token: "refresh", expires_at: Math.floor(Date.now() / 1000) + 3600,
    user_id: "u-1", first: "سالم", family: "العلي", providers: ["google"], complete: true });
  const { page, errors, context } = await appPage({
    storage: { "zad:device": "dev-old", "zad:viewer:ABCD": JSON.stringify({ id: "x", name: "غيري" }), "zad:account": session },
    rpc: { list_active_khatmahs: [], khatmah_mine: [], account_pull: { now: "2026-12-01T00:00:00Z", items: [] }, account_push: { ok: true, items: [] } }
  });
  let legacy = 0;
  await context.route(/\/functions\/v1\/telegram-idp\/legacy/, route => { legacy++; route.fulfill(json({ ok: true, id_token: "h.p.s" })); });
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.waitForFunction(() => localStorage.getItem("zad:legacy-account") === "1");
  /* خرج (الجلسة نُسيت)، ثم أُغلق التطبيق وفُتح */
  await page.addInitScript(() => { if (sessionStorage.getItem("t:out")) localStorage.removeItem("zad:account"); });
  await page.evaluate(() => { sessionStorage.setItem("t:out", "1"); localStorage.removeItem("zad:account"); });
  await page.reload({ waitUntil: "load" });
  await page.waitForTimeout(1200);
  assert.equal(legacy, 0, "the old name on this device does not sign anyone in");
  assert.equal(await page.evaluate(() => localStorage.getItem("zad:account")), null);
  assert.deepEqual(errors, []);
  await context.close();
});

test("an account deleted on another device signs this one out instead of asking for its details", async () => {
  /* المزامنة: account_pull يقول gone فتُنسى الجلسة */
  const sync = await appPage({ storage: { ...ACCOUNT }, rpc: { account_pull: { gone: true }, khatmah_mine: [], list_active_khatmahs: [] } });
  await sync.page.goto(BASE + "/", { waitUntil: "load" });
  await sync.page.waitForFunction(() => !localStorage.getItem("zad:account"), null, { timeout: 6000 });
  assert.deepEqual(sync.errors, []);
  await sync.context.close();
  /* «حسابي»: account_me يقول gone فيظهر الخروج لا نموذج البيانات */
  const { page, errors, context } = await appPage({ storage: { ...ACCOUNT },
    rpc: { account_me: { gone: true }, account_pull: { now: "2026-12-01T00:00:00Z", items: [] }, account_push: { ok: true, items: [] }, khatmah_mine: [], list_active_khatmahs: [] } });
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.click("#zt-menu-btn");
  await page.click("#zt-account");
  await page.waitForFunction(() => !localStorage.getItem("zad:account"), null, { timeout: 6000 });
  await page.waitForSelector("#zc-tg");
  assert.equal(await page.locator("#zc-screen input").count(), 0, "no details form for an account that no longer exists");
  assert.match(await page.textContent("#toast"), /حُذف هذا الحساب/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("each account on a device sends its own time zone, so its reminder comes at its own hour", async () => {
  const { page, errors, context } = await appPage({ storage: { ...ACCOUNT },
    rpc: { account_pull: { now: "2026-12-01T00:00:00Z", items: [] }, account_push: { ok: true, items: [] }, khatmah_mine: [], list_active_khatmahs: [] } });
  const zones = [];
  await context.route(/\/rpc\/account_time_zone/, route => { zones.push(JSON.parse(route.request().postData()).p_tz); route.fulfill(json(true)); });
  /* حساب سابق على هذا الجهاز أرسل التوقيت نفسه (المفتاح القديم للجهاز كله) */
  await context.addInitScript(() => localStorage.setItem("zad:account-zone", Intl.DateTimeFormat().resolvedOptions().timeZone));
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.waitForFunction(() => !!localStorage.getItem("zad:account-zone:u-me"), null, { timeout: 5000 });
  assert.equal(zones.length, 1, "this account's zone is sent");
  await page.reload({ waitUntil: "load" });
  await page.waitForTimeout(800);
  assert.equal(zones.length, 1, "and only once");
  assert.deepEqual(errors, []);
  await context.close();
});

/* زر «افتح زاد الخير» في رسالة البوت يُدخل صاحبه حسابه بضغطة، والرمز لا يبقى في العنوان. */
test("the bot's «open» button signs its owner into the account in one tap", async () => {
  const token = "ab".repeat(18);
  const { page, errors, context } = await appPage({
    rpc: { list_active_khatmahs: [], khatmah_mine: [], my_channel: { channel: "telegram" }, account_pull: { now: "2026-12-01T00:00:00Z", items: [] }, account_push: { ok: true, items: [] },
      account_me: { complete: true, name: "سالم العلي", providers: ["custom:zad-telegram"] } }
  });
  const links = [];
  await context.route(/\/functions\/v1\/telegram-idp\/link/, route => { links.push(JSON.parse(route.request().postData())); route.fulfill(json({ ok: true, id_token: "h.p.s" })); });
  await context.route(/\/auth\/v1\/token/, route => route.fulfill(json({ access_token: "access", refresh_token: "refresh", expires_in: 3600, user: { id: "u-me" } })));
  await context.route(/\/rpc\/khatmah_view/, route => route.fulfill(json(kstate({ me: route.request().headers().authorization === "Bearer access" ? "me" : null }))));
  await page.goto(`${BASE}/?login=${token}#ABCD`, { waitUntil: "load" });
  await page.waitForSelector(".myjuz", { timeout: 8000 });
  assert.deepEqual(links, [{ token }]);
  assert.equal(new URL(page.url()).searchParams.has("login"), false, "the token is gone from the address");
  assert.deepEqual(errors, []);
  await context.close();
});

/* الختمة الخاصة تُتصفَّح من بطاقتها دون رمزها (دون أسماء أهلها)، والانضمام إليها برمزها. */
test("a private khatmah card can be browsed without its code, and joining asks for the code", async () => {
  const id = "11111111-2222-3333-4444-555555555555";
  const peek = { ...kstate({ me: null }), code: undefined, members: [], memberCount: 7, organizerId: null,
    juz: Array.from({ length: 30 }, (_, i) => ({ status: i < 3 ? "done" : i < 5 ? "taken" : "free", ownerId: null })) };
  const { page, errors, context } = await appPage({ rpc: {
    list_active_khatmahs: [{ publicId: id, title: "ختمة العائلة", accessType: "private", participantCount: 7, reservedCount: 5, doneCount: 3, endDate: "2030-01-01" }],
    khatmah_peek: peek, khatmah_view: kstate({ me: null }) } });
  await context.route(/\/rpc\/match_khatmah_code/, route => route.fulfill(json(JSON.parse(route.request().postData()).p_code === "ABCD")));
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.click("#zk-launch-zad");
  await page.click(`[data-khatmah-card="${id}"]`);
  await page.waitForFunction(() => document.querySelectorAll("#app .cell").length >= 30, null, { timeout: 5000 });
  assert.equal(await page.$("#card-code"), null, "browsing needs no code");
  assert.match(await page.textContent('#app .cell[data-i="3"] .who'), /محجوز/, "no names, only the state");
  assert.match(await page.textContent(".people-count"), /٧/);
  await page.click("#btn-k-code");
  await page.fill("#card-code", "ZZZZ");
  await page.click("#card-go");
  await page.waitForFunction(() => /ليس لهذه الختمة/.test(document.getElementById("toast").textContent));
  await page.fill("#card-code", "ABCD");
  await page.waitForTimeout(800);
  await page.click("#card-go");
  await page.waitForSelector("#zc-tg", { timeout: 5000 });
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("zad:khatmah-intent")).code), "ABCD");
  assert.deepEqual(errors, []);
  await context.close();
});

/* سطر التذكير تحت «أجزاؤك»: متى وأين. ومن لا قناة له يرى تنبيهًا يدلّه على اختيارها. */
test("the reminder line says when and where the reminder comes, and warns when it cannot", async () => {
  let channel = { channel: "push", telegram: false, devices: 1, notify_via: "push" };
  const { page, errors, context } = await appPage({ storage: { ...ACCOUNT, "zad:last": "ABCD" },
    rpc: { khatmah_view: kstate(), list_active_khatmahs: [], khatmah_mine: [] } });
  await context.route(/\/rpc\/my_channel/, route => route.fulfill(json(channel)));
  await page.goto(BASE + "/#ABCD", { waitUntil: "load" });
  await page.waitForFunction(() => /بإشعارات التطبيق/.test(document.querySelector(".kremind")?.textContent || ""), null, { timeout: 5000 });
  assert.match(await page.textContent(".kremind"), /الساعة ٨:٠٠ مساءً/);
  channel = { channel: null, telegram: false, devices: 0, notify_via: "auto" };
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector(".kremind.warn #btn-channel", { timeout: 5000 });
  assert.deepEqual(errors, []);
  await context.close();
});

test("on Friday the home greets with «جمعتكم مباركة» and counts the Kahf pages read since Thursday's maghrib", async () => {
  const fri = new Date("2026-11-06T10:00:00").getTime();
  const pages = n => JSON.stringify(Object.fromEntries(Array.from({ length: n }, (_, i) => [293 + i, fri - 3600e3])));
  const { page, errors, context } = await appPage({ storage: { "zad:kahf-pages-v1": pages(5) } });
  await page.clock.install({ time: fri });
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.clock.runFor(1500);
  assert.equal(await page.textContent("#zt-greet-title"), "جمعتكم مباركة");
  const kahf = (await page.innerText("#zt-kahf")).replace(/\s+/g, " ");
  /* كتابع قراءة الجزء: من أبعد صفحة بلغها (٢٩٧)، لا من التي بعدها، وما قبلها مقروء. */
  assert.match(kahf, /الصفحة ٢٩٧/);
  assert.match(kahf, /قرأت ٤ من ١٢ صفحة/);
  assert.equal(await page.getAttribute(".zf-kahf .zt-btn", "href"), "/quran-read/?page=297&from=zad");
  assert.deepEqual(errors, []);
  await context.close();
});

test("«وردك اليوم» opens from the adhkar page, counts every tap, and Back returns to the adhkar page", async () => {
  const { page, errors, context } = await appPage();
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.click("#zt-adhkar [data-za-index]");
  await page.waitForFunction(() => !document.getElementById("za-screen").hidden, null, { timeout: 2000 });
  await page.click("[data-za-wird]");
  await page.click('[data-zw-tab="2"]');
  for (let i = 0; i < 5; i++) await page.click("#zw-tap");
  /* ذكرٌ قُرئ خارج التطبيق: «أتممته» يكمله، و«إعادة العدّ» تتراجع عنه. */
  await page.click('[data-zw-tab="0"]');
  await page.click("#zw-complete");
  assert.equal(await page.textContent("#zw-count"), "١٠٠");
  assert.equal(await page.isVisible("#zw-complete"), false);
  await page.click("#zw-reset");
  assert.equal(await page.textContent("#zw-count"), "٠");
  await page.click('[data-zw-tab="2"]');
  assert.equal(await page.textContent("#zw-count"), "٥");
  assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem("zad:wird-v1"))).counts, [0, 0, 5]);
  await page.goBack();
  await page.waitForFunction(() => document.getElementById("zw-screen").hidden, null, { timeout: 2000 });
  assert.equal(await page.isVisible("#za-screen .za-tiles"), true, "back on the adhkar page");
  await page.goBack();
  await page.waitForFunction(() => document.getElementById("za-screen").hidden, null, { timeout: 2000 });
  assert.deepEqual(errors, []);
  await context.close();
});

test("in the morning the adhkar card opens the morning adhkar, a full count moves to the next one, and Back returns home", async () => {
  const { page, errors, context } = await appPage();
  await page.clock.install({ time: new Date("2026-11-10T08:00:00").getTime() });
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.waitForSelector(".za-card-main");
  assert.match(await page.innerText(".za-card-main"), /أذكار الصباح[\s\S]*٣١ ذكرًا/);
  await page.click(".za-card-main");
  assert.equal(await page.textContent("#za-title"), "أذكار الصباح");
  assert.match(await page.innerText(".za-progress-row"), /الذكر ١ من ٣١/);
  assert.match(await page.innerText(".za-text"), /﴿٢٥٥﴾/, "Ayat al-Kursi from the mushaf text");
  await page.click("#za-tap");
  await page.clock.runFor(600);
  assert.match(await page.innerText(".za-progress-row"), /الذكر ٢ من ٣١/);
  for (let i = 0; i < 2; i++) await page.click("#za-tap");
  assert.equal(await page.textContent("#za-count"), "٢");
  assert.match(await page.innerText(".za-reader"), /من ٣/);
  await page.goBack();
  await page.waitForFunction(() => document.getElementById("za-screen").hidden, null, { timeout: 2000 });
  assert.match(await page.innerText(".za-card-main"), /أتممت ١ من ٣١/);
  /* أتمّها كلها: تنكمش البطاقة إلى سطر يفتح صفحة الأذكار. */
  await page.evaluate(() => {   /* المحفوظ لليوم، والعدّاد يُقصّ إلى عدد كل ذكر */
    const all = JSON.parse(localStorage.getItem("zad:adhkar-v1"));
    all.morning.counts = all.morning.counts.map(() => 999);
    localStorage.setItem("zad:adhkar-v1", JSON.stringify(all));
  });
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#zt-adhkar .zw-done");
  assert.match(await page.innerText("#zt-adhkar .zw-done"), /أتممتها، تقبّل الله منك/);
  await page.click("#zt-adhkar .zw-done");
  assert.equal(await page.isVisible("#za-screen .za-tiles"), true);
  assert.equal(await page.$("#za-screen .za-hero"), null, "no «now» card once they are done");
  assert.deepEqual(errors, []);
  await context.close();
});

/* لكل قسم رابط: يفتح الرئيسية على القسم، وزر المشاركة في الترأس ينسخ رابط ما هو مفتوح. */
test("an adhkar link opens its section, Back leads to the adhkar page, and the header shares the open page's link", async () => {
  const { page, errors, context } = await appPage();
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async text => { window.__copied = text; } } });
  });
  await page.goto(BASE + "/adhkar/evening/", { waitUntil: "load" });
  await page.waitForFunction(() => document.getElementById("za-title")?.textContent === "أذكار المساء", null, { timeout: 5000 });
  assert.equal(new URL(page.url()).search, "", "?adhkar= is removed from the address");
  await page.click("#za-share");
  await page.waitForFunction(() => window.__copied, null, { timeout: 2000 });
  assert.equal(await page.evaluate(() => window.__copied), new URL("/adhkar/evening/", BASE).href);
  await page.goBack();
  await page.waitForSelector("#za-screen .za-tiles");
  assert.equal(await page.textContent("#za-title"), "الأذكار");
  assert.equal(new URL(page.url()).search, "", "Back does not return to ?adhkar=");
  /* الضغطة الثانية على الزر نفسه خلال ٧٠٠ ملّي ثانية تُهمل عمدًا (bootstrap.mjs). */
  await page.waitForTimeout(750);
  await page.click("#za-share");
  await page.waitForFunction(() => window.__copied?.endsWith("/adhkar/"), null, { timeout: 2000 });
  await page.click("[data-za-wird]");
  await page.click("#zw-share");
  await page.waitForFunction(() => window.__copied?.endsWith("/adhkar/wird/"), null, { timeout: 2000 });
  /* زر الرجوع في الترأس: من الورد إلى صفحة الأذكار، ثم إلى الرئيسية. */
  await page.click("#zw-back");
  await page.waitForFunction(() => document.getElementById("zw-screen").hidden);
  await page.click("#za-back");
  await page.waitForFunction(() => document.getElementById("za-screen").hidden);
  assert.deepEqual(errors, []);
  await context.close();
});

test("the sleep adhkar link to reading and listening to as-Sajda and al-Mulk", async () => {
  const { page, errors, context } = await appPage();
  await page.goto(BASE + "/adhkar/sleep/", { waitUntil: "load" });
  await page.waitForFunction(() => document.getElementById("za-title")?.textContent === "أذكار النوم");
  for (let i = 0; i < 40 && !(await page.$(".za-surahs a")); i++) await page.click("#za-next");   /* إلى ذكر فيه سور */
  const links = await page.$$eval(".za-surahs a", list => list.map(a => [a.closest("p").textContent.split(":")[0], a.textContent, a.getAttribute("href")]));
  assert.deepEqual(links, [["سورة السجدة", "قراءة", "/quran-read/32/?from=zad"], ["سورة السجدة", "استماع", "/quran-listen/32/"],
    ["سورة الملك", "قراءة", "/quran-read/67/?from=zad"], ["سورة الملك", "استماع", "/quran-listen/67/"]]);
  assert.deepEqual(errors, []);
  await context.close();
});

/* الصلاة القائم وقتها: «الآن» فوقها ورابط أذكارها تحتها. للفجر زيادات، والفجر ينتهي بالشروق. */
test("the prayer card marks the current prayer and links to its adhkar, with Fajr's extras and nothing after sunrise", async () => {
  const prayer = JSON.stringify({ land: "اليابان", city: "ناها", lat: 26.2124, lng: 127.6809, tz: "Asia/Tokyo", method: "MuslimWorldLeague", madhab: "Shafi" });
  for (const [at, name, total] of [["2026-11-10T16:00:00+09:00", "العصر", "١٢"], ["2026-11-10T06:10:00+09:00", "الفجر", "١٤"], ["2026-11-10T08:30:00+09:00", null, null]]) {
    const { page, errors, context } = await appPage({ storage: { "zad:prayer": prayer } });
    await page.clock.setFixedTime(new Date(at));
    await page.goto(BASE + "/", { waitUntil: "load" });
    await page.waitForSelector(".zt-prayers li");
    if (!name) {
      assert.equal(await page.$(".zt-prayers li.is-now"), null, `${at}: no prayer between sunrise and dhuhr`);
      assert.equal(await page.$(".zt-adhkar-link"), null);
    } else {
      assert.match(await page.innerText(".zt-prayers li.is-now"), new RegExp(`الآن[\\s\\S]*${name}`));
      assert.equal((await page.innerText(".zt-adhkar-link")).trim(), `أذكار بعد صلاة ${name}`);
      await page.click(".zt-adhkar-link");
      assert.equal(await page.textContent("#za-title"), `أذكار بعد صلاة ${name}`);
      assert.match(await page.innerText(".za-progress-row"), new RegExp(`من ${total}`));
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
});


/* تعديل بداية الشهر في شاشة المواقيت يغيّر التاريخ الهجري فيها وفي «اليوم» معًا
   (onDatesChange في prayer-screen.mjs تعيد رسمهما). */
test("adjusting the Hijri date on the prayer screen moves the date there and on the home page", async () => {
  const prayer = JSON.stringify({ land: "اليابان", city: "ناها", lat: 26.2124, lng: 127.6809, tz: "Asia/Tokyo", method: "MuslimWorldLeague", madhab: "Shafi" });
  const { page, errors, context } = await appPage({ storage: { "zad:prayer": prayer } });
  await page.clock.setFixedTime(new Date("2026-11-10T12:00:00+09:00"));
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.waitForSelector("#zt-hijri:not(:empty)");
  const homeBefore = await page.textContent("#zt-hijri");
  await page.click("#zk-launch-prayer");
  await page.click("[data-zp-adj-toggle]");
  const screenBefore = await page.textContent(".zp-daytitle .zt-hijri");
  await page.click('[data-zp-adj="1"]');
  assert.notEqual(await page.textContent(".zp-daytitle .zt-hijri"), screenBefore, "the prayer screen date moves");
  assert.notEqual(await page.textContent("#zt-hijri"), homeBefore, "the home date moves with it");
  assert.equal(await page.evaluate(() => localStorage.getItem("zad:hijri-adjust")), "1");
  assert.deepEqual(errors, []);
  await context.close();
});

test("a reload stays on the screen that is showing (home, khatmahs or prayer times)", async () => {
  const { page, errors, context } = await appPage();
  await page.goto(BASE + "/?section=khatmahs", { waitUntil: "load" });
  await page.reload({ waitUntil: "load" });
  assert.equal(await page.evaluate(() => document.body.classList.contains("zk-launch-open")), false, "still khatmahs");
  await page.click("#zk-tab-home");
  assert.equal(new URL(page.url()).searchParams.get("section"), null);
  await page.reload({ waitUntil: "load" });
  assert.equal(await page.evaluate(() => document.body.classList.contains("zk-launch-open")), true, "home after reload");
  await page.click("#zk-launch-prayer");
  await page.reload({ waitUntil: "load" });
  assert.equal(await page.evaluate(() => !document.getElementById("zt-prayer-page").hidden), true, "prayer after reload");
  assert.deepEqual(errors, []);
  await context.close();
});

test("with an active khatmah, a reload on home stays on home (the khatmah code is not left in the address)", async () => {
  const { page, errors, context } = await appPage({
    rpc: { khatmah_view: kstate(), list_active_khatmahs: [], khatmah_mine: [] },
    storage: { ...ACCOUNT, "zad:last": "ABCD" }
  });
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.click("#zk-launch-zad");
  await page.waitForFunction(() => document.querySelectorAll("#app .cell").length >= 30, null, { timeout: 5000 });
  await page.reload({ waitUntil: "load" });
  assert.equal(await page.evaluate(() => document.body.classList.contains("zk-launch-open")), false, "khatmah after reload");
  await page.click("#zk-tab-home");
  assert.equal(new URL(page.url()).hash, "");
  await page.reload({ waitUntil: "load" });
  assert.equal(await page.evaluate(() => document.body.classList.contains("zk-launch-open")), true, "home after reload");
  assert.deepEqual(errors, []);
  await context.close();
});

test("live sync: joins the khatmah's channel, and a «changed» signal refreshes home and the khatmah screen at once", async () => {
  let done = 7;
  const state = () => kstate({ juz: i => ({ status: i < done ? "done" : (i === 9 ? "taken" : "free"), ownerId: i < done ? "org" : (i === 9 ? "me" : null) }) });
  const sockets = [], joins = [];
  const { page, errors, context } = await appPage({
    storage: { ...ACCOUNT, "zad:last": "ABCD" }, rpc: { khatmah_mine: [], my_channel: { channel: "telegram" } },
    realtime: ws => {
      sockets.push(ws);
      ws.onMessage(raw => {
        const m = JSON.parse(raw);
        if (m.event === "phx_join") { joins.push(m); ws.send(JSON.stringify({ topic: m.topic, event: "phx_reply", ref: m.ref, payload: { status: "ok", response: {} } })); }
      });
    }
  });
  await context.route(/\/rpc\/khatmah_view/, route => route.fulfill(json(state())));
  const signal = () => sockets.at(-1).send(JSON.stringify({ topic: "realtime:khatmah:ABCD", event: "broadcast", payload: { type: "broadcast", event: "changed", payload: { id: "x" } } }));

  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.waitForFunction(() => document.querySelector(".zt-ring-label b")?.textContent === "٧", null, { timeout: 5000 });
  assert.equal(joins[0].topic, "realtime:khatmah:ABCD");
  assert.equal(joins[0].payload.config.private, false);

  done = 8; signal();
  await page.waitForFunction(() => document.querySelector(".zt-ring-label b")?.textContent === "٨", null, { timeout: 3000 });

  await page.click("#zk-launch-zad");
  await page.waitForFunction(() => document.querySelectorAll("#app .cell").length >= 30, null, { timeout: 5000 });
  assert.equal(await page.evaluate(() => document.querySelectorAll("#app .cell.done").length), 8);
  done = 9; signal();
  await page.waitForFunction(() => document.querySelectorAll("#app .cell.done").length === 9, null, { timeout: 3000 });

  /* الخادم يغلق الاتصال: يعود العميل ويشترك من جديد. */
  const count = sockets.length;
  await sockets.at(-1).close();
  for (let i = 0; i < 40 && sockets.length === count; i++) await page.waitForTimeout(100);
  assert.ok(sockets.length > count, "reconnected");
  for (let i = 0; i < 20 && joins.length < 2; i++) await page.waitForTimeout(100);
  assert.equal(joins.at(-1).topic, "realtime:khatmah:ABCD");
  assert.deepEqual(errors, []);
  await context.close();
});

/* بدء ختمة جديدة لمجموعة كبيرة قد يتجاوز مهلة الرد بينما يتمّ في الخادم: الواجهة تتحقق من
   رقم الختمة بدل أن تقول «تعذّر الاتصال» وتبقى النافذة مفتوحة. */
test("a new round that completes on the server after the response is lost is reported as started", async () => {
  const { page, errors, context } = await appPage({
    rpc: { list_active_khatmahs: [], khatmah_mine: [], my_channel: { channel: "telegram" } },
    storage: { ...ACCOUNT, "zad:last": "ABCD" }
  });
  let started = false, auth = "";
  await context.route(/\/rpc\/khatmah_view/, route => route.fulfill(json(kstate({ me: "org", organizer: true, roundNo: started ? 2 : 1 }))));
  await context.route(/\/functions\/v1\/announce/, route => { started = true; auth = route.request().headers().authorization; return route.abort("connectionreset"); });
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.click("#zk-launch-zad");
  await page.waitForSelector("#btn-manage");
  await page.click("#btn-manage");
  await page.click("#s-next");
  await page.click("#d-go");
  await page.waitForFunction(() => document.getElementById("toast")?.textContent === "بدأت ختمة جديدة", null, { timeout: 5000 });
  assert.equal(auth, "Bearer access", "the organizer is known by the account session");
  assert.equal(await page.locator("#d-go").count(), 0, "the date dialog is closed");
  assert.deepEqual(errors.filter(e => !/net::ERR|Failed to fetch/i.test(e)), []);
  await context.close();
});

/* المشرف يُعرف من حسابه: الرسالة تخرج بجلسته، ولا رمز يُطلب ولا يُرسل. */
test("an organizer's message goes out with the account session and no organizer code", async () => {
  const { page, errors, context } = await appPage({
    rpc: { list_active_khatmahs: [], khatmah_mine: [], my_channel: { channel: "telegram" }, khatmah_view: kstate({ me: "org", organizer: true }) },
    storage: { ...ACCOUNT, "zad:last": "ABCD" }
  });
  const sends = [];
  await context.route(/\/functions\/v1\/send-message/, route => {
    sends.push({ body: JSON.parse(route.request().postData()), auth: route.request().headers().authorization });
    return route.fulfill(json({ ok: true, sent: 1 }));
  });
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.click("#zk-launch-zad");
  await page.waitForSelector("#btn-manage");
  await page.click("#btn-manage");
  await page.click("#s-msg");
  await page.fill("#msg-text", "السلام عليكم");
  await page.click("#msg-go");
  await page.click("[data-confirm-ok]");
  for (let i = 0; i < 30 && !sends.length; i++) await page.waitForTimeout(100);
  assert.equal(sends.length, 1);
  assert.deepEqual(sends[0].body, { code: "ABCD", to: null, text: "السلام عليكم" });
  assert.equal(sends[0].auth, "Bearer access");
  assert.deepEqual(errors, []);
  await context.close();
});

/* «ما تيسّر»: الزر يفعّل الوضع (الوسم وسطر «التالي»)، والضغطة الثانية تطفئه.
   الصوت هنا ممنوع، فالمطلوب حالة الواجهة لا التلاوة نفسها. */
test("«ما تيسّر» turns on with its tag and up-next line, and a second press turns it off", async () => {
  const { page, errors, context } = await readerPage();
  try {
    await page.goto(BASE + "/quran-listen/?from=zad", { waitUntil: "load" });
    await page.waitForSelector(".zl-card .zl-tayassur");
    await page.click(".zl-tayassur");
    await page.waitForFunction(() => document.querySelector(".zl-tayassur").getAttribute("aria-pressed") === "true");
    assert.match(await page.locator(".zl-eyebrow").innerText(), /ما تيسّر/);
    assert.match(await page.locator(".zl-upnext").innerText(), /^التالي: سورة /);
    assert.doesNotMatch(await page.locator(".zl-qari-name").innerText(), /الحمود/, "never the whole-surah reciter");
    await page.click(".zl-tayassur");
    await page.waitForFunction(() => document.querySelector(".zl-tayassur").getAttribute("aria-pressed") === "false");
    assert.equal(await page.locator(".zl-upnext").isHidden(), true);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/* الانتقال من سورة إلى أخرى مع قارئ موقّت (ملف للسورة وتوقيت للآيات): توقيت السورة
   الجديدة يتأخر، والملف القديم ما زال يُسمع. كان توقيته ينقل الآية الجارية إليه فتظهر
   «الآية ١٢١ من ٤» ولا تبدأ السورة الجديدة. الصوت والتوقيت هنا وهميان ومحليّان. */
test("switching surah with a timed reciter starts the new surah from its first ayah", { skip: ENGINE !== "chromium" && "mp3 playback is checked in Chromium" }, async () => {
  const { page, errors, context } = await readerPage();
  const { surahs } = JSON.parse(readFileSync(path.join(root, "src/discovery/catalog.json"), "utf8"));
  const verses = Object.fromEntries(surahs.map(s => [s.n, s.verses]));
  const tone = readFileSync(path.join(root, "tests/browser/tone-12s.mp3"));
  const cors = { "Access-Control-Allow-Origin": "*" };
  await context.addInitScript(() => localStorage.setItem("zad:qcf4:qari", "Husary_128kbps"));
  await context.route(/mp3quran\.net\/api\/v3\/ayat_timing\/reads/, route => route.fulfill({ headers: cors,
    json: [{ id: 8, name: "محمود خليل الحصري", rewaya: "حفص عن عاصم - مرتل", folder_url: "https://audio.test/husary/" }] }));
  await context.route(/mp3quran\.net\/api\/v3\/ayat_timing\?surah=\d+/, async route => {
    const s = Number(route.request().url().match(/surah=(\d+)/)[1]);
    await new Promise(r => setTimeout(r, 800));
    /* 40ms لكل آية، فالآية ١٢١ من البقرة عند الثانية ٤٫٨ من الملف. */
    route.fulfill({ headers: cors, json: Array.from({ length: verses[s] }, (_, i) => ({ ayah: i + 1, start_time: i * 40, end_time: (i + 1) * 40 })) });
  });
  await context.route(/^https:\/\/audio\.test\//, route => route.fulfill({ status: 200, contentType: "audio/mpeg", body: tone, headers: { ...cors, "Accept-Ranges": "bytes" } }));
  try {
    await page.goto(BASE + "/quran-listen/?from=zad", { waitUntil: "load" });
    await page.waitForSelector(".zl-row-main");
    assert.match(await page.locator(".zl-qari-name").innerText(), /الحصري/);
    await page.locator(".zl-row-main").nth(1).click();
    await page.waitForFunction(() => !document.querySelector("audio").paused, null, { timeout: 8000 });
    await page.evaluate(() => { document.querySelector("audio").currentTime = 4.82; });
    await page.waitForFunction(() => /الآية ١٢١ من/.test(document.querySelector(".zl-ayah").textContent), null, { timeout: 3000 });
    await page.locator(".zl-row-main").nth(111).click();
    await page.waitForFunction(() => document.querySelector(".zl-name").textContent.includes("الإخلاص") && !document.querySelector("audio").paused && document.querySelector("audio").currentTime < 1, null, { timeout: 5000 });
    assert.equal(await page.locator(".zl-ayah").innerText(), "الآية ١ من ٤");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/* المصحف من زاد الخير نفسه (QCF V4)، والتجويد يبدّل مجموعة الألوان فقط: الكلمات وأحجامها لا تتغيّر. */
test("the mushaf comes from Zad itself, and tajweed only switches the colour palette", async () => {
  const { page, errors, context } = await readerPage();
  const external = [];
  context.on("request", r => { if (/jsdelivr\.net|tarteel\.ai/.test(r.url())) external.push(r.url()); });
  try {
    await page.goto(BASE + "/quran-read/?page=5");
    const root = page.locator('.page[data-page="5"]');
    await root.locator(".word.end").first().waitFor({ state: "attached" });
    await page.waitForTimeout(400);
    const state = () => root.evaluate(el => ({
      word: getComputedStyle(el.querySelector(".word:not(.allah):not(.end)")).fontPalette,
      allah: getComputedStyle(el.querySelector(".word.allah")).fontPalette,
      widths: [...el.querySelectorAll(".line-inner")].map(l => Math.round(l.getBoundingClientRect().width)),
      tajweed: document.documentElement.dataset.tajweed
    }));
    const before = await state();
    assert.equal(before.tajweed, "off");
    assert.equal(before.word, "--q005lt", "reading uses the single-colour palette");
    assert.equal(before.allah, "--q005la", "the name of Allah keeps its red");
    await page.locator("#tajweedBtn").evaluate(b => b.click());
    const after = await state();
    assert.equal(after.tajweed, "on");
    assert.equal(after.word, "--q005lj");
    assert.equal(after.allah, "--q005lj", "tajweed colours replace the red, as in the tajweed mushaf");
    assert.deepEqual(after.widths, before.widths, "words and lines keep their size");
    await page.locator("#tajweedBtn").evaluate(b => b.click());
    assert.equal((await state()).word, "--q005lt");
    assert.deepEqual(external, [], "no Mushaf file comes from another server");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/* «حسابي» في القائمة: الدخول بزر البوت ← رمز هوية من telegram-idp ← جلسة Supabase. الحساب الجديد
   يُسأل بياناته (الاسم مقترح من تيليغرام، وكل الخانات إلزامية)، ثم تظهر الشاشة باسمه وتُضاف
   ختماته، والخروج ينسى الجلسة، والرجوع يغلق الشاشة. */
test("my account signs in with Telegram, asks a new account its details, and signs out", async () => {
  const nonce = "abcdefabcdefabcdefabcdefabcdef12";
  let claims = 0, profile = null, signIns = [], outs = 0;
  const { page, errors, context } = await appPage({ rpc: {
    account_tg_start: nonce,
    account_pull: { now: "2026-12-01T00:00:00Z", items: [] },
    account_push: { ok: true, items: [] },
    khatmah_mine: [{ code: "ABCD", publicId: "p", title: "ختمة العائلة", organizer: false, doneCount: 0, mine: [] }] } });
  const reply = (route, body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await context.route(/\/functions\/v1\/telegram-idp\/claim/, route => reply(route, ++claims < 2 ? { ok: false, pending: true }
    : { ok: true, id_token: "header.payload.sig", first: "Salem", last: "", memberships: [{ code: "ABCD", id: "سالم", name: "سالم" }] }));
  await context.route(/\/auth\/v1\/token/, route => { signIns.push(JSON.parse(route.request().postData())); reply(route,
    { access_token: "access", refresh_token: "refresh", expires_in: 3600, user: { id: "u-1" } }); });
  await context.route(/\/auth\/v1\/logout/, route => { outs++; route.fulfill({ status: 204, body: "" }); });
  await context.route(/\/rpc\/account_me/, route => reply(route, profile ? { complete: true, ...profile, providers: ["custom:zad-telegram"] }
    : { complete: false, name: "", providers: ["custom:zad-telegram"] }));
  await context.route(/\/rpc\/account_set_profile/, route => { const b = JSON.parse(route.request().postData());
    profile = { name: b.p_name }; reply(route, true); });
  await page.goto(`${BASE}/`, { waitUntil: "load" });
  await page.click("#zt-menu-btn");
  await page.click("#zt-account");
  await page.click("#zc-tg");
  /* حساب جديد له اسم في تيليغرام: يُحفظ له دون أن يُسأل. */
  await page.waitForSelector("#zc-out", { timeout: 10000 });
  assert.deepEqual(signIns[0], { provider: "custom:zad-telegram", id_token: "header.payload.sig" });
  assert.deepEqual(profile, { name: "Salem" }, "the Telegram name is saved without a form");
  assert.match(await page.textContent("#zc-name"), /Salem/);
  /* تعديل الاسم: حقل واحد، والفراغات الزائدة تُحذف، والفارغ لا يُحفظ. */
  await page.click("#zc-rename");
  await page.waitForSelector("#zc-name-input");
  assert.equal(await page.inputValue("#zc-name-input"), "Salem");
  assert.equal(await page.locator("#zc-form input").count(), 1, "only the name is asked");
  await page.fill("#zc-name-input", "   ");
  assert.equal(await page.isDisabled("#zc-save"), true, "a blank name is not saved");
  await page.fill("#zc-name-input", "  سالم   العلي ");
  await page.click("#zc-save");
  await page.waitForSelector("#zc-out");
  assert.deepEqual(profile, { name: "سالم العلي" });
  assert.match(await page.textContent("#zc-name"), /سالم العلي/);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("zad:account")).refresh_token), "refresh");
  assert.equal(await page.evaluate(() => localStorage.getItem("zad:account-tg")), null, "the pending request is cleared");
  /* ختماته من حسابه: أحدثها تصير الختمة النشطة على هذا الجهاز الجديد. */
  await page.waitForFunction(() => localStorage.getItem("zad:last") === "ABCD", null, { timeout: 5000 });
  await page.evaluate(() => Object.defineProperty(navigator, "credentials", { configurable: true,
    value: { preventSilentAccess: () => { window.__noSilent = true; return Promise.resolve(); } } }));
  /* ما يخص صاحب الحساب على الجهاز يُمحى بالخروج، وإعدادات الجهاز تبقى */
  await page.evaluate(() => { localStorage.setItem("zad:qcf4:page-bookmarks", "[5]"); localStorage.setItem("zad:hafiz-words", "{\"1:1:1\":1}"); localStorage.setItem("zad:qcf4:theme", "dark"); });
  await page.click("#zc-out");
  await page.waitForFunction(() => !localStorage.getItem("zad:account"));
  assert.equal(outs, 1);
  assert.deepEqual(await page.evaluate(() => [localStorage.getItem("zad:qcf4:page-bookmarks"), localStorage.getItem("zad:hafiz-words"), localStorage.getItem("zad:qcf4:theme")]),
    [null, null, "dark"], "a shared phone keeps nothing of the account that left it");
  await page.waitForFunction(() => window.__noSilent === true, null, { timeout: 2000 });
  await page.waitForSelector("#zc-tg");
  await page.goBack();
  await page.waitForSelector("#zc-screen", { state: "hidden" });
  assert.deepEqual(errors, []);
  await context.close();
});

/* مزامنة الحساب: جهازان بحساب واحد (خادم وهمي في الاختبار). علامة الحفظ على الأول تظهر على
   الثاني، والوضع الليلي المختار في الحساب يغلب الوضع الافتراضي لجهاز جديد، وإزالة العلامة على
   الثاني تزيلها من الأول. */
test("two devices on one account share bookmarks and preferences", async () => {
  const store = new Map();
  let clock = Date.now() - 600000;
  const iso = () => new Date(clock += 1000).toISOString();
  const server = (fn, body) => {
    if (fn === "account_me") return { name: "سالم العلي", complete: true, providers: ["telegram"] };
    if (fn === "account_pull") {
      const since = body.p_since ? Date.parse(body.p_since) - 120000 : -Infinity;
      return { now: iso(), items: [...store].filter(([, r]) => Date.parse(r.updated_at) > since).map(([key, r]) => ({ key, ...r })) };
    }
    if (fn === "account_push") return { ok: true, items: body.p_items.map(it => {
      const cur = store.get(it.key);
      if (cur && (!it.base || Date.parse(cur.updated_at) > Date.parse(it.base))) return { key: it.key, conflict: true, ...cur };
      const updated_at = iso();
      store.set(it.key, { value: it.value, updated_at });
      return { key: it.key, updated_at };
    }) };
    return null;
  };
  const session = JSON.stringify({ access_token: "access", refresh_token: "refresh", expires_at: Math.floor(Date.now() / 1000) + 3600,
    user_id: "u-1", first: "سالم", family: "العلي", providers: ["custom:zad-telegram"], complete: true });
  const device = async storage => {
    const app = await appPage({ storage: { "zad:account": session, ...storage } });
    await app.context.route(/\/rpc\/account_/, route => {
      const fn = route.request().url().match(/rpc\/([a-z_]+)/)[1];
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(server(fn, JSON.parse(route.request().postData() || "{}"))) });
    });
    await app.page.goto(`${BASE}/`, { waitUntil: "load" });
    return app;
  };
  const read = (page, key) => page.evaluate(k => localStorage.getItem(k), key);
  /* يطلب مزامنة (حدث «online») حتى يتحقق الشرط: طلب يأتي أثناء مزامنة جارية ينتظر التالية. */
  const until = async (page, check, arg) => {
    for (let i = 0; i < 40; i++) {
      if (await page.evaluate(check, arg)) return;
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await page.waitForTimeout(250);
    }
    assert.fail(`sync did not settle: ${check}`);
  };

  const a = await device({ "zad:qcf4:page-bookmarks": JSON.stringify([{ page: 50, savedAt: clock - 5000, kind: "hifz" }]), "zad:qcf4:theme": "dark" });
  for (let i = 0; i < 40 && !(store.has("bookmarks.pages") && store.has("prefs.reader")); i++) await a.page.waitForTimeout(250);
  assert.ok(store.has("bookmarks.pages") && store.has("prefs.reader"), "the first device fills the account");

  const b = await device({ "zad:qcf4:theme": "light" });
  await b.page.waitForFunction(() => (localStorage.getItem("zad:qcf4:page-bookmarks") || "").includes('"hifz"'), null, { timeout: 8000 });
  assert.equal(JSON.parse(await read(b.page, "zad:qcf4:page-bookmarks"))[0].page, 50);
  assert.equal(await read(b.page, "zad:qcf4:theme"), "dark", "the account's theme wins over a new device's default");
  assert.equal(await b.page.evaluate(() => document.documentElement.dataset.zkTheme), "dark", "and the open page follows it");

  await b.page.evaluate(() => localStorage.setItem("zad:qcf4:page-bookmarks", "[]"));
  await until(b.page, () => !JSON.parse(localStorage.getItem("zad:account-sync")).groups["bookmarks.pages"].map.hifz.v);
  await until(a.page, () => !(localStorage.getItem("zad:qcf4:page-bookmarks") || "").includes("hifz"));
  assert.deepEqual(a.errors, []);
  assert.deepEqual(b.errors, []);
  await a.context.close();
  await b.context.close();
});

/* «آخر الزيارات»: القفز من الفهرس إلى موضع بعيد يحفظ الموضع المتروك، دون إعادة تحميل، والصفحة
   الواحدة مرة واحدة. التقليب صفحة صفحة لا يُعدّ زيارة. */
test("jumping from the index records the place left in recent visits", async () => {
  const { page, errors, context } = await readerPage();
  await page.goto(BASE + "/quran-read/?page=300");
  await page.locator('.page[data-page="300"] .word').first().waitFor();
  const openSurah = async name => {
    await page.evaluate(() => document.querySelector('.page[data-page] .page-meta-link[data-index-tab="s"]')?.click());
    const row = page.locator(".quran-index-row-main", { hasText: name }).first();
    await row.waitFor();
    await row.evaluate(el => el.click());
  };
  await openSurah("سورة الناس");
  await page.locator('.page[data-page="604"] .word').first().waitFor();
  await page.evaluate(() => document.getElementById("nextBtn").click());
  await openSurah("سورة الفاتحة");
  await page.locator('.page[data-page="1"] .word').first().waitFor({ timeout: 10000 });
  await openSurah("سورة الناس");
  await page.locator('.page[data-page="604"] .word').first().waitFor();
  const pages = await page.evaluate(() => JSON.parse(localStorage.getItem("zad:qcf4:recent-visits") || "[]").map(v => v.page));
  assert.deepEqual(pages, [1, 604, 300]);
  assert.deepEqual(errors, []);
  await context.close();
});

/* المسار تمريرٌ أفقي اتجاهه rtl (scroll-view.mjs): الصفحة المفتوحة على الشاشة فعلًا، لا في الصفحة فقط،
   عند الفتح وبعد التقليب بالزر. «ظاهرة» عند Playwright لا تعني أنها داخل الشاشة، فيُقاس موضعها. */
test("the open page sits on screen at open and after a turn", async () => {
  const { page, errors, context } = await readerPage();
  await page.goto(BASE + "/quran-read/?page=300");
  await page.locator('.page[data-page="300"] .word').first().waitFor();
  const left = n => page.evaluate(p => Math.round(document.querySelector(`.page[data-page="${p}"]`).getBoundingClientRect().left), n);
  const state = () => page.evaluate(() => { const t = document.getElementById("track"); return JSON.stringify({ left: t.scrollLeft, width: t.clientWidth }); });
  await page.waitForFunction(() => Math.abs(document.querySelector('.page[data-page="300"]').getBoundingClientRect().left) < 2, null, { timeout: 5000 }).catch(() => {});
  assert.ok(Math.abs(await left(300)) < 2, `page 300 on screen (left ${await left(300)}, ${await state()})`);
  await page.evaluate(() => document.getElementById("nextBtn").click());
  await page.locator('.page[data-page="301"] .word').first().waitFor();
  await page.waitForFunction(() => Math.abs(document.querySelector('.page[data-page="301"]').getBoundingClientRect().left) < 2, null, { timeout: 5000 }).catch(() => {});
  assert.ok(Math.abs(await left(301)) < 2, `page 301 on screen after the turn (left ${await left(301)}, ${await state()})`);
  assert.deepEqual(errors, []);
  await context.close();
});

/* التقليب بالسحب: الصفحة تتبع الإصبع أثناء السحب، والسحب القصير يرتد، والطويل يقلب. ثم القفزة
   من الفهرس تُظهر «الرجوع إلى صفحة …» الذي يعيد إلى الموضع المتروك ويختفي. */
test("the page follows a swipe, a short one springs back, and a jump offers the way back", async () => {
  const { page, errors, context } = await readerPage();
  await page.goto(BASE + "/quran-read/?page=300");
  await page.locator('.page[data-page="300"] .word').first().waitFor();
  await page.locator('.page[data-page="301"] .word').first().waitFor();
  /* المسار تمريرٌ أفقي اتجاهه rtl: الصفحة p عند scrollLeft = -(p-1) × العرض. */
  const offset = () => page.evaluate(() => { const t = document.getElementById("track"); return Math.abs(t.scrollLeft) / t.clientWidth + 1; });
  const atPage = async p => {
    try { await page.waitForFunction(n => { const t = document.getElementById("track"); return Math.abs(Math.abs(t.scrollLeft) - (n - 1) * t.clientWidth) < 1; }, p, { timeout: 10000 }); }
    catch (e) {
      const st = await page.evaluate(() => { const t = document.getElementById("track"); return { left: t.scrollLeft, width: t.clientWidth, snap: getComputedStyle(t).scrollSnapType, cls: t.className, url: location.search }; });
      throw new Error(`track not at page ${p}: ${JSON.stringify(st)}`);
    }
  };
  const y = 420;
  await page.mouse.move(150, y);
  await page.mouse.down();
  await page.mouse.move(170, y, { steps: 3 });
  await page.mouse.move(200, y, { steps: 3 });
  const mid = await offset();
  assert.ok(mid > 300.02 && mid < 301, `the page moves with the finger before it is lifted (${mid})`);
  await page.waitForTimeout(200);   // توقف الإصبع قبل رفعه: ليس دفعة
  await page.mouse.up();
  await atPage(300);
  await page.mouse.move(60, y);
  await page.mouse.down();
  await page.mouse.move(150, y, { steps: 4 });
  await page.mouse.move(260, y, { steps: 4 });
  await page.mouse.up();
  await atPage(301);
  const back = page.locator(".zk-return.show");
  assert.equal(await back.count(), 0, "turning a page is not a jump");
  await page.evaluate(() => document.querySelector('.page[data-page] .page-meta-link[data-index-tab="s"]')?.click());
  const row = page.locator(".quran-index-row-main", { hasText: "سورة الناس" }).first();
  await row.waitFor();
  await row.evaluate(el => el.click());
  await page.locator('.page[data-page="604"] .word').first().waitFor();
  await back.waitFor();
  assert.match(await back.textContent(), /الرجوع إلى\s*٣٠١/);
  await back.locator(".zk-return-go").click();
  await atPage(301);
  await page.waitForFunction(() => !document.querySelector(".zk-return.show"));
  assert.deepEqual(errors, []);
  await context.close();
});

/* غريب القرآن (السراج) ملوّن في حفص: لمسة على كلمة ملوّنة تُظهر معناها، و«غريب الصفحة» يجمعها، وزر «معاني»
   يطفئ التلوين. ولمسة على رقم الآية تضع علامة التوقف، و«تراجع» يزيلها. */
test("gharib words show their meaning, and tapping an ayah number sets the stop mark with undo", async () => {
  const { page, errors, context } = await readerPage();
  await page.goto(BASE + "/quran-read/?page=3");
  const gharib = page.locator('.page[data-page="3"] .word.gharib');
  await gharib.first().waitFor();
  await gharib.first().click();
  const pop = page.locator(".gh-pop");
  await pop.waitFor();
  assert.match(await pop.textContent(), /طَبَعَ اللهُ/);
  /* اللمسة الثانية على الكلمة نفسها تغلق الفقاعة والزر ولا تحدد آية؛ واللمسة على غيرها تغلقهما فقط. */
  await gharib.first().click();
  await pop.waitFor({ state: "detached" });
  await page.locator(".gh-all.show").waitFor({ state: "detached" }).catch(() => {});
  assert.equal(await page.locator(".gh-all.show").count(), 0, "the all-meanings button goes with it");
  assert.equal(await page.locator(".selected").count(), 0, "closing does not select");
  await gharib.first().click();
  await pop.waitFor();
  await page.locator('.page[data-page="3"] .word:not(.gharib):not(.end)').nth(4).click();
  await pop.waitFor({ state: "detached" });
  assert.equal(await page.locator(".selected").count(), 0, "a tap elsewhere only closes the meaning");
  const other = gharib.nth(3);
  await gharib.first().click();
  await pop.waitFor();
  await other.click();
  await pop.waitFor();
  assert.doesNotMatch(await pop.textContent(), /طَبَعَ اللهُ/, "another gharib word opens its own meaning at once");
  await gharib.first().click();   // وكلمة غريبة أخرى ثانيةً: معناها هي
  await pop.waitFor();
  assert.match(await pop.textContent(), /طَبَعَ اللهُ/);
  await page.locator(".gh-all").click();
  const sheet = page.locator(".backdrop .gh-list");
  await sheet.waitFor();
  assert.ok(await sheet.locator(".gh-row").count() >= 5, "the page's gharib list");
  /* الإبلاغ عن معنى: الزر بجانب المصدر يُظهر علامة لكل معنى، والبلاغ يحمل الصفحة والآية والعبارة. */
  const reports = [];
  await page.route("**/rest/v1/rpc/submit_content_report", async route => { reports.push(route.request().postDataJSON()); await route.fulfill({ json: 7 }); });
  await page.route("**/functions/v1/report-notify", route => route.fulfill({ json: {} }));
  await page.locator('.backdrop .zc-source [aria-label="الإبلاغ عن خطأ"]').click();
  assert.equal(await page.locator(".backdrop .gh-row .zc-rep").count(), await page.locator(".backdrop .gh-row").count(), "a report mark beside every meaning");
  assert.match(await page.locator(".backdrop .zc-rephint").textContent(), /للإبلاغ عن خطأ، اضغط\s*بجانب النص الخطأ/, "the same hint as in the cards");
  await page.locator(".backdrop .gh-row .zc-rep").first().click();
  await page.locator(".backdrop .zc-repform textarea").fill("المعنى ناقص");
  await page.locator(".backdrop .zc-repform button").click();
  await page.locator(".backdrop .zc-repdone", { hasText: "وصل البلاغ" }).waitFor();
  assert.equal(reports.length, 1);
  assert.equal(reports[0].p_section, "gharib");
  assert.equal(reports[0].p_page, 3);
  assert.equal(reports[0].p_riwaya, "hafs");
  assert.equal(reports[0].p_note, "المعنى ناقص");
  assert.match(reports[0].p_location, /^غريب الصفحة 3، الآية 2:7: /);
  await page.locator(".backdrop .close-sheet").click();
  /* التلوينان لا يجتمعان: التجويد يطفئ الغريب، وتشغيل الغريب يطفئ التجويد ويعيده. */
  await page.evaluate(() => document.getElementById("tajweedBtn").click());
  await page.waitForFunction(() => !document.querySelector('.page[data-page="3"] .word.gharib'));
  assert.equal(await page.locator("#gharibBtn").getAttribute("aria-pressed"), "false");
  await page.evaluate(() => document.getElementById("tajweedBtn").click());
  await gharib.first().waitFor();
  await page.evaluate(() => document.getElementById("tajweedBtn").click());
  await page.waitForFunction(() => document.documentElement.dataset.tajweed === "on");
  await page.evaluate(() => document.getElementById("gharibBtn").click());
  await page.waitForFunction(() => document.documentElement.dataset.tajweed !== "on");
  await gharib.first().waitFor();
  /* المفتاح في قائمة المصحف: الصف كله يبدّله. */
  await page.evaluate(() => document.getElementById("readerMenuBtn").click());
  await page.locator('#readerMenu [data-rm-for="gharibBtn"]').click();
  assert.equal(await page.locator("#gharibBtn").getAttribute("aria-pressed"), "false");
  await page.keyboard.press("Escape");
  await page.locator("#readerMenu").waitFor({ state: "hidden" });
  await page.waitForFunction(() => !document.querySelector('.page[data-page="3"] .word.gharib'));
  assert.equal(await page.evaluate(() => localStorage.getItem("zad:gharib")), "0");
  const end = page.locator('.page[data-page="3"] .word.end').nth(2);
  const key = await end.getAttribute("data-ayah");
  await end.click();
  await page.waitForFunction(k => JSON.parse(localStorage.getItem("zad:stop-mark") || "null")?.ayah === k, key);
  assert.equal(await end.evaluate(el => el.classList.contains("stop-mark")), true);
  await page.locator("#toast .toast-act").click();
  await page.waitForFunction(() => !localStorage.getItem("zad:stop-mark"));
  assert.equal(await end.evaluate(el => el.classList.contains("stop-mark")), false);
  assert.deepEqual(errors, []);
  await context.close();
});

/* التسميع: زر العين بجانب رقم الصفحة (أو مفتاحه في «قائمة المصحف») يخفي الكلمات وتبقى أرقام الآيات،
   ولمس الآية يكشفها ثم يخفيها. الحالة تبقى عند إعادة التحميل، والعين ثانية تنهيه. */
test("recitation hides the ayahs from the eye beside the page number, and a tap reveals one", async () => {
  const { page, errors, context } = await readerPage();
  try {
    await page.goto(BASE + "/quran-read/?page=3");
    const root = page.locator('.page[data-page="3"]');
    await root.locator(".word.end").first().waitFor();
    const eye = root.locator(".page-footer .rc-eye");
    const opacity = () => root.locator(".word:not(.end)").first().evaluate(el => getComputedStyle(el).opacity);
    assert.equal(await eye.getAttribute("aria-pressed"), "false");
    await eye.click();
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.page[data-page="3"] .word:not(.end)')).opacity === "0");
    assert.equal(await eye.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("#reciteBtn").getAttribute("aria-pressed"), "true", "the menu switch follows");
    assert.notEqual(await root.locator(".word.end").first().evaluate(el => getComputedStyle(el).opacity), "0", "ayah numbers stay");
    assert.equal(await page.locator("body.hidden-tools").count(), 1, "the eye does not toggle the tools");
    const end = root.locator(".word.end").nth(1), key = await end.getAttribute("data-ayah");
    await end.click();
    assert.ok(await root.locator(`.word.rc-shown[data-ayah="${key}"]`).count() > 1, "the tapped ayah shows");
    assert.equal(await root.locator(".rc-shown").count(), await root.locator(`[data-ayah="${key}"][data-gi]`).count(), "only that ayah");
    assert.equal(await page.evaluate(() => localStorage.getItem("zad:stop-mark")), null, "a tap reveals instead of setting the stop mark");
    assert.equal(await page.locator(".selected").count(), 0, "and does not select");
    await end.click();
    assert.equal(await root.locator(".rc-shown").count(), 0, "a second tap hides it again");
    /* الضغطة المطوّلة لا أثر لها في التسميع */
    const w = await root.locator(".word:not(.end)").nth(5).boundingBox();
    await page.mouse.move(w.x + w.width / 2, w.y + w.height / 2); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
    assert.equal(await page.locator(".ayah-menu.show").count(), 0, "no menu");
    assert.equal(await page.locator(".selected").count(), 0, "no selection");
    await page.reload();
    await root.locator(".word.end").first().waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.recite), "on", "the session survives a reload");
    await page.evaluate(() => document.getElementById("readerMenuBtn").click());
    await page.locator('#readerMenu [data-rm-for="reciteBtn"]').click();
    assert.equal(await page.locator("#reciteBtn").getAttribute("aria-pressed"), "false", "the menu switch ends it");
    assert.equal(await eye.getAttribute("aria-pressed"), "false");
    assert.equal(await opacity(), "1", "ending restores the page");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/* العرض الشاقولي: مفتاحه في «قائمة المصحف». الصفحات متتابعة بارتفاع واحد، والتمرير يغيّر الصفحة الحالية
   ويحفظ الموضع، والانتقال إلى صفحة يمرّر إليها، والسحب الأفقي لا يقلّب، وإطفاؤه يعيد التقليب عند الصفحة نفسها. */
test("the vertical view scrolls through pages, follows the reading position, and switches back in place", async () => {
  const { page, errors, context } = await readerPage();
  try {
    await page.goto(BASE + "/quran-read/?page=9");
    await page.locator('.page[data-page="9"] .word.end').first().waitFor();
    /* حجم الخط بعد أن تستقر ملاءمة الصفحة (تحت الحمل قد تُضبط مرتين: قبل اكتمال الخط وبعده). */
    const sizeNow = () => page.locator('.page[data-page="9"] .line-inner').first().evaluate(el => el.style.fontSize);
    let pagedSize = await sizeNow();
    for (let i = 0; i < 20; i++) { await page.waitForTimeout(150); const s = await sizeNow(); if (s === pagedSize) break; pagedSize = s; }
    await page.evaluate(() => document.getElementById("readerMenuBtn").click());
    await page.locator('#readerMenu [data-rm-for="viewBtn"]').click();
    assert.equal(await page.locator("#viewBtn").getAttribute("aria-pressed"), "true");
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(() => localStorage.getItem("zad:view")), "scroll");
    const geo = () => page.evaluate(() => {
      const t = document.getElementById("track"), h = document.querySelector(".page").offsetHeight;
      return { top: t.scrollTop, h, client: t.clientHeight, page9: document.querySelector('.page[data-page="9"]').getBoundingClientRect().top,
        same: [1, 9, 300, 604].every(p => document.querySelector(`.page[data-page="${p}"]`).offsetHeight === h),
        last: JSON.parse(localStorage.getItem("zad:qcf4:last-position")).page };
    });
    let g = await geo();
    assert.ok(g.same, "pages share one height");
    assert.ok(Math.abs(g.page9) <= 1, `page 9 opens at the top (${g.page9})`);
    assert.equal(g.h, g.client, "each page is the screen's height, as in the paged view");
    await page.waitForFunction(px => document.querySelector('.page[data-page="9"] .line-inner').style.fontSize === px, pagedSize);
    await page.evaluate(() => document.getElementById("track").scrollBy(0, document.querySelector(".page").offsetHeight));
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("zad:qcf4:last-position")).page === 10);
    await page.locator('.page[data-page="10"] .word.end').first().waitFor();
    /* السحب الأفقي لا يقلّب في هذا العرض */
    const area = await page.locator("#track").boundingBox();
    await page.mouse.move(area.x + area.width * .2, area.y + area.height * .5);
    await page.mouse.down();
    await page.mouse.move(area.x + area.width * .8, area.y + area.height * .5, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("zad:qcf4:last-position")).page), 10);
    /* الانتقال إلى صفحة بعيدة يمرّر إليها */
    await page.locator('.page[data-page="10"] .page-no').click();
    await page.locator(".ps-step").nth(1).click();
    await page.waitForFunction(() => Math.abs(document.querySelector('.page[data-page="11"]').getBoundingClientRect().top) <= 1);
    await page.keyboard.press("Escape");
    /* الإطفاء يعيد التقليب عند الصفحة نفسها */
    await page.evaluate(() => { document.getElementById("readerMenuBtn").click(); });
    await page.locator('#readerMenu [data-rm-for="viewBtn"]').click();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => Math.abs(document.querySelector('.page[data-page="11"]').getBoundingClientRect().left) <= 1);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.view), "pages");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/* القراءة التلقائية: خيار مستقل في القائمة. لا تبدأ قبل تنزيل المصحف (تعرض «تنزيل»). حين تبدأ تشغّل العرض
   الشاقولي دون أن تغيّر اختيار القارئ، وتنزلق الصفحات، ولا يظهر إلا زر الإيقاف. الإيقاف (أو لمس الصفحة) يفتح
   السرعة بالدقائق للجزء، وتُحفظ. والإنهاء يعيد التقليب عند الصفحة نفسها. */
test("auto reading is its own option: it turns on the vertical view, scrolls, pauses into its speed panel and ends back in paged view", async () => {
  const { page, errors, context } = await readerPage();
  try {
    await page.goto(BASE + "/quran-read/?page=9");
    await page.locator('.page[data-page="9"] .word.end').first().waitFor();
    await page.evaluate(() => document.getElementById("readerMenuBtn").click());
    await page.locator("#autoReadBtn").click();
    await page.locator("#toast", { hasText: "المصحف المنزّل" }).waitFor();
    assert.equal(await page.locator("#autoReadBar").isVisible(), false, "not before the mushaf is downloaded");
    /* كأن حزمة الأساس نزلت: حالتها كما يرسلها عامل الخدمة */
    await page.evaluate(() => { localStorage.setItem("zad:packs-status-v1", JSON.stringify({ packs: { base: { state: "ready" } }, at: Date.now() })); });
    await page.reload();
    await page.locator('.page[data-page="9"] .word.end').first().waitFor();
    /* كبعض الهواتف: scrollTop يُقرأ أقل قليلًا مما كُتب (تقريب إلى بكسل الجهاز). كان هذا يُنهيها فورًا. */
    await page.evaluate(() => {
      const d = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop"), t = document.getElementById("track");
      Object.defineProperty(t, "scrollTop", { configurable: true, get() { return Math.max(0, d.get.call(this) - .364); }, set(v) { d.set.call(this, v); } });
    });
    await page.evaluate(() => document.getElementById("readerMenuBtn").click());
    await page.locator("#autoReadBtn").click();
    await page.locator("#autoReadBar .ar-main").waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.view), "scroll", "it turns on the vertical view");
    assert.equal(await page.evaluate(() => localStorage.getItem("zad:view")), null, "without changing the saved choice");
    await page.locator("#autoReadBar .ar-panel").waitFor({ state: "hidden" });   // أثناء الانزلاق زر الإيقاف وحده
    const top = await page.evaluate(() => document.getElementById("track").scrollTop);
    await page.waitForFunction(t => document.getElementById("track").scrollTop > t + 3, top);
    await page.locator("#autoReadBar .ar-main").click();
    await page.locator('#autoReadBar [data-ar="settings"]').waitFor();
    assert.equal(await page.locator("#autoReadBar .ar-panel").isVisible(), false, "pausing alone does not open the speed");
    await page.locator('#autoReadBar [data-ar="settings"]').click();
    await page.locator("#autoReadBar .ar-panel").waitFor();
    assert.match(await page.locator("#autoReadBar .ar-speed").textContent(), /٢٠\s*دقيقة للجزء/);
    const held = await page.evaluate(() => document.getElementById("track").scrollTop);
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => document.getElementById("track").scrollTop), held, "a pause holds the page");
    /* «−» ينقص الدقائق و«+» يزيدها، كما يقرأ الرقم */
    await page.locator('#autoReadBar [data-ar="less"]').click();
    assert.equal(await page.evaluate(() => localStorage.getItem("zad:auto-read-minutes")), "18");
    await page.evaluate(() => { const b = document.querySelector('#autoReadBar [data-ar="less"]'); for (let i = 0; i < 9 && !b.disabled; i++) b.click(); });
    assert.equal(await page.evaluate(() => localStorage.getItem("zad:auto-read-minutes")), "10", "ten minutes is the least");
    await page.evaluate(() => { const b = document.querySelector('#autoReadBar [data-ar="more"]'); for (let i = 0; i < 15 && !b.disabled; i++) b.click(); });
    assert.equal(await page.evaluate(() => localStorage.getItem("zad:auto-read-minutes")), "60", "sixty minutes is the most");
    await page.evaluate(() => localStorage.setItem("zad:auto-read-minutes", "10"));
    for (let i = 0; i < 11; i++) await page.locator('#autoReadBar [data-ar="less"]').click();
    await page.locator("#autoReadBar .ar-main").click();
    await page.waitForFunction(t => document.getElementById("track").scrollTop > t + 2, held);
    await page.locator("#autoReadBar .ar-panel").waitFor({ state: "hidden" });   // المتابعة تطوي السرعة
    await page.mouse.move(200, 400); await page.mouse.down(); await page.mouse.up();
    await page.locator('#autoReadBar[data-state="paused"]').waitFor();
    const at = await page.evaluate(() => JSON.parse(localStorage.getItem("zad:qcf4:last-position")).page);
    await page.locator('#autoReadBar [data-ar="close"]').click();
    assert.equal(await page.locator("#autoReadBar").isVisible(), false);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.view), "pages", "ending returns to paged view");
    await page.waitForFunction(p => Math.abs(document.querySelector(`.page[data-page="${p}"]`).getBoundingClientRect().left) <= 1, at);
    /* عند آخر المصحف تنتهي وحدها، ولا تنتهي قبله. */
    await page.goto(BASE + "/quran-read/?page=604");
    await page.locator('.page[data-page="604"] .word.end').first().waitFor();
    await page.evaluate(() => { localStorage.setItem("zad:auto-read-minutes", "10"); document.getElementById("readerMenuBtn").click(); });
    await page.locator("#autoReadBtn").click();
    await page.locator("#toast", { hasText: "عند آخر المصحف" }).waitFor({ timeout: 15000 });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/* القائمة العائمة لا تغطي الآية: فوقها إن اتسع، وإلا تحتها. */
test("the long-press menu never covers its ayah, even at the top of the page", async () => {
  const { page, errors, context } = await readerPage();
  try {
    await page.goto(BASE + "/quran-read/?page=9");
    const root = page.locator('.page[data-page="9"]');
    await root.locator(".word.end").first().waitFor();
    /* تحت الحمل قد تُضبط الصفحة مرة ثانية بعد اكتمال الخط: تُقاس الحدود بعد استقرارها. */
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    for (const pick of ["first", "last"]) {
      const word = root.locator(".word:not(.end)")[pick]();
      const key = await word.getAttribute("data-ayah"), w = await word.boundingBox();
      await page.mouse.move(w.x + w.width / 2, w.y + w.height / 2); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
      await page.locator(".ayah-menu.show").waitFor();
      const overlap = await page.evaluate(k => {
        const m = document.querySelector(".ayah-menu.show").getBoundingClientRect();
        return [...document.querySelectorAll(`.page[data-page="9"] [data-ayah="${k}"]`)].some(el => {
          const r = el.getBoundingClientRect();
          return r.height && r.top < m.bottom - 1 && r.bottom > m.top + 1 && r.left < m.right && r.right > m.left;
        }) || m.top < 0 || m.bottom > innerHeight;
      }, key);
      assert.equal(overlap, false, `the menu stays clear of the ${pick} ayah and on screen`);
      await page.keyboard.press("Escape");
      await page.mouse.click(5, 420);
    }
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/* علامة التوقف في تبويب «الانتقال إلى» في الفهرس: أول القائمة، وتفتح آيتها، وتُزال من هنا. */
test("the stop mark is listed first under «الانتقال إلى» in the index, opens its ayah and can be removed there", async () => {
  const { page, errors, context } = await readerPage();
  try {
    await page.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("zad:stop-mark", JSON.stringify({ page: 51, ayah: "3:13", savedAt: Date.now() })); } });
    await page.goto(BASE + "/quran-read/?page=3");
    await page.locator('.page[data-page="3"] .word.end').first().waitFor();
    await page.evaluate(() => document.querySelector('.page[data-page="3"] .page-meta-link[data-index-tab]').click());
    await page.locator('.quran-index-tab[data-tab="m"]').click();
    const row = page.locator(".ref-stop .quran-bookmark-row");
    await row.waitFor();
    assert.match(await row.textContent(), /سورة آل عمران · الآية ١٣/);
    await row.locator(".quran-bookmark-open").click();
    await page.locator('.page[data-page="51"] [data-ayah="3:13"].selected').first().waitFor();
    await page.evaluate(() => document.querySelector('.page[data-page="51"] .page-meta-link[data-index-tab]').click());
    await page.locator('.quran-index-tab[data-tab="m"]').click();
    await page.locator(".ref-stop .quran-bookmark-del").click();
    await page.locator(".ref-stop").waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => localStorage.getItem("zad:stop-mark")), null);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/* جلسة التحفيظ: من «قائمة المصحف». النطاق يُقترح من الصفحة، والعدّادات محدودة، والسكتة تُنتظر بعد كل آية
   بقدرها، وحين تنتهي الجلسة مع «اختبار بعد الجلسة» تُخفى آياتها وحدها للتسميع. */
test("a memorization session plays its range with a pause after each ayah, then hides only its ayahs for recitation", async () => {
  const { page, errors, context } = await readerPage();
  try {
    await page.addInitScript(() => {
      localStorage.setItem("zad:qcf4:qari", JSON.stringify({ id: "Ayman_Sowaid_64kbps" }));
      const paused = new WeakMap();
      Object.defineProperty(HTMLMediaElement.prototype, "paused", { get() { return paused.get(this) !== false; } });
      Object.defineProperty(HTMLMediaElement.prototype, "duration", { get() { return .4; } });
      HTMLMediaElement.prototype.play = async function () { paused.set(this, false); window.__plays = (window.__plays || []).concat([[this.id, this.getAttribute("src"), performance.now()]]); };
      HTMLMediaElement.prototype.pause = function () { paused.set(this, true); };
    });
    await page.goto(BASE + "/quran-read/?page=3");
    await page.locator('.page[data-page="3"] .word.end').first().waitFor();
    await page.evaluate(() => document.getElementById("readerMenuBtn").click());
    await page.locator("#memorizeBtn").click();
    const sh = page.locator(".backdrop", { hasText: "جلسة التحفيظ" });
    await sh.waitFor();
    assert.equal(await sh.locator("#mzSurah").inputValue(), "2");
    assert.equal(await sh.locator("#mzFrom").inputValue(), "6", "the range starts at the page's first ayah");
    assert.equal(await sh.locator("#mzTo").inputValue(), "16", "and ends at its last");
    const step = k => sh.locator(`.mz-step[data-k="${k}"]`);
    assert.equal(await step("group").locator("b").textContent(), "٣ مرات");
    await step("group").locator('[data-d="-1"]').click(); await step("group").locator('[data-d="-1"]').click();
    assert.equal(await step("group").locator("b").textContent(), "مرة");
    assert.equal(await step("group").locator('[data-d="-1"]').isDisabled(), true, "at least once");
    assert.equal(await step("each").locator("b").textContent(), "بدون");
    assert.equal(await step("silence").locator("b").textContent(), "مرة");
    await sh.locator("#mzTo").selectOption("7");
    assert.equal(await sh.locator("#mzTest").getAttribute("aria-pressed"), "true");
    await sh.locator(".mz-help-btn").click();
    await page.locator(".backdrop", { hasText: "أنواع التكرار" }).locator(".close-sheet").click();
    await sh.locator("#mzStart").click();
    await page.waitForFunction(() => (window.__plays || []).some(p => p[0] === "audio" && /002006\.mp3$/.test(p[1])));
    /* نهاية الآية الأولى: سكتة بقدرها (٠٫٤ ث) ثم الثانية */
    const ended = await page.evaluate(() => { document.getElementById("audio").dispatchEvent(new Event("ended")); return performance.now(); });
    await page.waitForFunction(() => window.__plays.some(p => p[0] === "audio" && /002007\.mp3$/.test(p[1])));
    const gap = await page.evaluate(t => window.__plays.find(p => p[0] === "audio" && /002007\.mp3$/.test(p[1]))[2] - t, ended);
    assert.ok(gap >= 380, `the second ayah waits for the pause (${Math.round(gap)}ms)`);
    await page.evaluate(() => document.getElementById("audio").dispatchEvent(new Event("ended")));
    await page.waitForFunction(() => document.documentElement.dataset.recite === "on");
    const root = page.locator('.page[data-page="3"]');
    assert.equal(await root.locator('[data-ayah="2:6"][data-gi]:not(.rc-shown)').count() > 0, true, "the session's ayahs are hidden");
    assert.equal(await root.locator('[data-ayah="2:8"][data-gi]:not(.rc-shown)').count(), 0, "others stay");
    await root.locator('.word.end[data-ayah="2:6"]').click();
    assert.ok(await root.locator('[data-ayah="2:6"].rc-shown').count() > 0, "a tap reveals a session ayah");
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("zad:memorize")).group), 1, "the settings are kept");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/* دليل الاستخدام: في أول فتح، على الصفحة ٣ برواية حفص، والخطوة تتقدم حين يجرّبها المستخدم. ولا أثر له:
   تعود الرواية وعلامة التوقف والصفحة كما كانت، ولا يظهر ثانية إلا من «قائمة المصحف». */
test("the first-use guide runs on page 3 in Hafs, advances when each gesture is tried, and leaves no trace", async () => {
  const { page, errors, context } = await readerPage({ guide: true });
  try {
    await page.addInitScript(() => { if (!sessionStorage.getItem("g")) { sessionStorage.setItem("g", "1"); localStorage.setItem("zad:riwaya", "warsh"); localStorage.setItem("zad:stop-mark", JSON.stringify({ page: 51, ayah: "3:13", savedAt: 5 })); } });
    await page.goto(BASE + "/quran-read/?page=200");
    const card = page.locator(".gd-card.in"), step = () => card.locator(".gd-count").textContent();
    await card.waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.riwaya), "hafs");
    assert.equal(await step(), "١ من ٨");
    const P = '.page[data-page="3"]';
    await page.locator(`${P} .word[data-ayah="2:9"]`).first().click();
    await page.waitForFunction(() => document.querySelector(".gd-count")?.textContent === "٢ من ٨");
    const w = await page.locator(`${P} .word[data-ayah="2:10"][data-text="قُلُوبِهِم"]`).boundingBox();
    assert.ok(Math.abs(await page.locator(".gd-hole").evaluate(h => h.getBoundingClientRect().top + h.offsetHeight / 2)) - (w.y + w.height / 2) < 30, "the long-press step points at «قلوبهم»");
    await page.mouse.move(w.x + w.width / 2, w.y + w.height / 2); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
    await page.waitForFunction(() => document.querySelector(".gd-count")?.textContent === "٣ من ٨");
    assert.equal(await page.locator(".ayah-menu.show").count(), 0, "the menu closes before the next step");
    await page.locator(`${P} .word.gharib`).first().click();
    await page.waitForFunction(() => document.querySelector(".gd-count")?.textContent === "٤ من ٨");
    await page.locator(`${P} .word.end[data-ayah="2:8"]`).click();
    await page.waitForFunction(() => document.querySelector(".gd-count")?.textContent === "٥ من ٨");
    /* اللمس خارج العنصر المقصود لا يصل إلى الصفحة */
    await page.mouse.click(200, 420);
    assert.equal(await page.locator(".selected").count(), 0);
    await page.locator(`${P} .rc-eye`).click();
    await page.waitForFunction(() => document.querySelector(".gd-count")?.textContent === "٦ من ٨");
    assert.notEqual(await page.evaluate(() => document.documentElement.dataset.recite), "on", "recitation turns off again");
    /* ما يُفتح للمشاهدة يُرى ولا يُختار منه: بطاقة الروايات، ومسطرة الصفحات، والقائمة. */
    await page.locator(`${P} .riwaya-btn`).click();
    await page.locator(".riwaya-sheet").waitFor();
    assert.equal(await page.locator(".riwaya-sheet").evaluate(el => getComputedStyle(el).pointerEvents), "none", "no riwaya is chosen inside the guide");
    await page.waitForFunction(() => document.querySelector(".gd-count")?.textContent === "٧ من ٨", null, { timeout: 8000 });
    assert.equal(await page.locator(".riwaya-sheet").count(), 0);
    await page.locator(`${P} .page-no`).click();
    await page.locator(".ps-sheet").waitFor();
    await page.waitForFunction(() => document.querySelector(".gd-count")?.textContent === "٨ من ٨", null, { timeout: 8000 });
    assert.ok(await page.evaluate(() => Math.abs(document.querySelector('.page[data-page="3"]').getBoundingClientRect().left) < innerWidth / 4), "still on page 3");
    assert.equal(await page.locator(".gd-skip").textContent(), "حسنًا");
    await page.locator("#readerMenuBtn").click();
    await page.locator(".reader-menu:not([hidden])").waitFor();
    await page.locator(".guide").waitFor({ state: "detached", timeout: 8000 });
    assert.equal(await page.locator(".reader-menu:not([hidden])").count(), 0, "the menu closes with the guide");
    await page.locator('.page[data-page="200"] .dk-end').first().waitFor();
    assert.deepEqual(await page.evaluate(() => [document.documentElement.dataset.riwaya, JSON.parse(localStorage.getItem("zad:stop-mark")).ayah, localStorage.getItem("zad:guide-v3")]), ["warsh", "3:13", "1"]);
    /* ومن القائمة متى شاء */
    await page.evaluate(() => document.getElementById("readerMenuBtn").click());
    await page.locator("#guideBtn").click();
    await card.waitFor();
    await page.locator(".gd-skip").click();
    await page.locator(".guide").waitFor({ state: "detached" });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/* الدليل يبقى على صفحته مهما حدث: مع التجويد والعرض الشاقولي مفعّلين، وبعد انتقال من خارجه أو سحب؛ و«التالي»
   ينقل الفتحة إلى عنصر ظاهر في الشاشة. ثم يعود التجويد والعرض كما كانا. (بلاغ مستخدم، ١٤ ديسمبر) */
test("the guide stays on its page through tajweed, the vertical view, swipes and late navigation, and restores them", async () => {
  const { page, errors, context } = await readerPage({ guide: true });
  try {
    await page.addInitScript(() => { if (!sessionStorage.getItem("g")) { sessionStorage.setItem("g", "1"); localStorage.setItem("zad:mushaf-tajweed", "1"); localStorage.setItem("zad:view", "scroll"); } });
    await page.goto(BASE + "/quran-read/?page=50");
    const card = page.locator(".gd-card.in");
    await card.waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.tajweed), "off", "tajweed is off inside the guide");
    assert.equal(await page.evaluate(() => document.documentElement.dataset.view), "pages", "and the vertical view");
    const onScreen = () => page.evaluate(() => { const h = document.querySelector(".gd-hole").getBoundingClientRect(), p = document.querySelector('.page[data-page="3"]').getBoundingClientRect();
      return Math.abs(p.left) < 2 && h.width > 10 && h.height > 10 && h.bottom < innerHeight; });
    await page.waitForTimeout(500);
    assert.ok(await onScreen(), JSON.stringify(await page.evaluate(() => [document.querySelector(".gd-hole").getBoundingClientRect().toJSON(), document.querySelector('.page[data-page="3"]').getBoundingClientRect().left])));
    /* انتقال من خارج الدليل (زر الصفحة التالية) وسحب: يعود إلى الصفحة ٣ */
    await page.evaluate(() => document.getElementById("nextBtn").click());
    await page.waitForFunction(() => Math.abs(document.querySelector('.page[data-page="3"]').getBoundingClientRect().left) < 2, null, { timeout: 5000 });
    const box = await page.locator(".gd-hole").boundingBox();
    await page.mouse.move(box.x + box.width * .8, box.y + box.height / 2); await page.mouse.down();
    await page.mouse.move(box.x + box.width * .1, box.y + box.height / 2, { steps: 8 }); await page.mouse.up();
    await page.waitForTimeout(600);
    assert.ok(await onScreen(), "a swipe does not turn the page");
    for (let i = 2; i <= 8; i++) {
      await card.locator(".gd-next").click();
      await page.waitForFunction(n => document.querySelector(".gd-count")?.textContent.startsWith(n), new Intl.NumberFormat("ar-EG").format(i));
      await page.waitForTimeout(450);
      assert.ok(await onScreen(), `step ${i} points at something on the screen`);
    }
    await card.locator(".gd-next").click();
    await page.locator(".guide").waitFor({ state: "detached" });
    await page.waitForFunction(() => document.documentElement.dataset.tajweed === "on" && document.documentElement.dataset.view === "scroll");
    assert.equal(await page.evaluate(() => localStorage.getItem("zad:view")), "scroll");
    /* ويعود إلى الصفحة التي انتقل إليها القارئ أثناءه (زر التالي من الصفحة ٣: الرابعة)، لا إلى ما قبلها. */
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("zad:qcf4:last-position")).page), 4);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/* الدليل لا يبدأ فوق الصفحة الرئيسية؛ يبدأ حين يفتح المستخدم سورة، وبعده يعود إليها لا إلى الفاتحة. (بلاغ أيمن) */
test("the guide waits for the reader and then returns to the surah the user opened", async () => {
  const { page, errors, context } = await readerPage({ guide: true });
  try {
    await page.goto(BASE + "/quran-read/");
    const index = page.locator('.quran-index[data-home-mode="1"]');
    await index.waitFor();
    await page.waitForTimeout(2500);
    assert.equal(await page.locator(".guide").count(), 0, "not over the home index");
    await index.locator(".quran-index-row-main", { hasText: "الكهف" }).first().click();
    const card = page.locator(".gd-card.in");
    await card.waitFor({ timeout: 10000 });
    await page.locator(".gd-skip").click();
    await page.locator(".guide").waitFor({ state: "detached" });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("zad:qcf4:last-position") || "{}").page === 293);
    await page.waitForFunction(() => Math.abs(document.querySelector('.page[data-page="293"]').getBoundingClientRect().left) < 2, null, { timeout: 5000 });   // على الكهف، لا الفاتحة
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/* «قائمة الأدوات» في الفهرس: الاسم نفسه الذي في المصحف، و«دليل الاستخدام» بدل دليل المشغّل القديم (حُذف). */
test("the index's tools menu is named like the reader's and opens the usage guide", async () => {
  const { page, errors, context } = await readerPage();
  try {
    await page.goto(BASE + "/quran-read/?page=40");
    await page.locator('.page[data-page="40"] .word.end').first().waitFor();
    await page.evaluate(() => document.querySelector('.page[data-page="40"] .page-meta-link[data-index-tab]').click());
    await page.locator('[data-hub-action="more"]').click();
    const sh = page.locator(".backdrop", { hasText: "قائمة الأدوات" });
    await sh.waitFor();
    assert.equal(await sh.locator("text=دليل مشغّل التلاوة").count(), 0, "the old player guide is gone");
    await sh.locator('[data-hub="guide"]').click();
    await page.locator(".gd-card.in").waitFor();
    await page.locator(".gd-skip").click();
    await page.locator(".guide").waitFor({ state: "detached" });
    await page.waitForFunction(() => Math.abs(document.querySelector('.page[data-page="40"]').getBoundingClientRect().left) < 2, null, { timeout: 5000 });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/* ربط تيليغرام بحساب دخل بـGoogle: زر البوت نفسه، ثم رمز الهوية مع link_identity بجلسة الحساب،
   فتظهر طريقتا الدخول ويختفي زر الربط. */
/* «التذكيرات» في «حسابي»: مخفي حتى تُضبط مفاتيح الإشعارات في الخادم، ثم يقول أين تصل التذكيرات
   ويعرض تفعيل الإشعارات على هذا الجهاز. */
test("the account's reminders section shows the channel and offers this device's notifications once push is set up", async () => {
  const session = JSON.stringify({ access_token: "access", refresh_token: "refresh", expires_at: Math.floor(Date.now() / 1000) + 3600,
    user_id: "u-1", first: "سالم", family: "العلي", providers: ["custom:zad-telegram"], complete: true });
  let via = "auto";
  const open = async publicKey => {
    const app = await appPage({ storage: { "zad:account": session }, rpc: {
      account_pull: { now: "2026-12-01T00:00:00Z", items: [] }, account_push: { ok: true, items: [] }, account_time_zone: true } });
    const reply = (route, body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    await app.context.route(/\/rpc\/my_channel/, route => reply(route, { channel: "telegram", telegram: true, devices: 0, notify_via: via }));
    await app.context.route(/\/rpc\/account_notify_via/, route => { via = JSON.parse(route.request().postData()).p_via; return reply(route, true); });
    await app.context.route(/\/rpc\/account_me/, route => reply(route, { complete: true, name: "سالم العلي", providers: ["custom:zad-telegram"] }));
    await app.context.route(/\/functions\/v1\/push-config/, route => reply(route, { publicKey }));
    /* حال الإشعارات ثابتة في الاختبار: Chromium بلا واجهة يبدأ والإذن ممنوع، وWebKit يُعرّف نفسه
       جهاز Mac باللمس (أي آيفون أو آيباد في التطبيق). هنا: هاتف أندرويد لم يُسأل بعد. */
    await app.context.addInitScript(() => {
      Object.defineProperty(navigator, "platform", { configurable: true, get: () => "Linux armv8l" });
      if (!window.Notification) window.Notification = { requestPermission: async () => "default" };
      Object.defineProperty(window.Notification, "permission", { configurable: true, get: () => "default" });
      if (!window.PushManager) window.PushManager = function PushManager() {};
    });
    await app.page.goto(`${BASE}/`, { waitUntil: "load" });
    await app.page.click("#zt-menu-btn");
    await app.page.click("#zt-account");
    await app.page.waitForSelector("#zc-rename");
    return app;
  };

  const off = await open(null);
  await off.page.waitForTimeout(500);
  assert.equal(await off.page.isHidden("#zc-notify"), true, "hidden until the server has push keys");
  assert.deepEqual(off.errors, []);
  await off.context.close();

  const on = await open("BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U");
  await on.page.waitForSelector("#zc-notify:not([hidden])");
  const text = (await on.page.innerText("#zc-notify")).replace(/\s+/g, " ");
  assert.match(text, /التذكيرات/);
  assert.match(text, /أين تفضّل أن يصلك التذكير؟/);
  assert.equal(await on.page.isChecked('input[name="zc-via"][value="auto"]'), true, "Telegram is the default");
  assert.equal(await on.page.locator("#zc-notify .zc-n-line").count(), 0, "no extra line while reminders go to Telegram");
  /* يختار إشعارات التطبيق وهذا الجهاز غير مفعّل: يظهر زر تفعيلها عليه */
  await on.page.click('label:has(input[name="zc-via"][value="push"])');
  await on.page.waitForSelector("#zc-n-on");
  assert.equal(via, "push", "the choice is saved");
  assert.match(await on.page.innerText("#zc-n-on"), /فعّل إشعارات التطبيق على هذا الجهاز/);
  /* نافذة قصيرة: لا تنضغط قوائم «حسابي» لتتّسع، بل تتمرّر الصفحة. */
  await on.page.setViewportSize({ width: 390, height: 520 });
  await on.page.waitForTimeout(200);
  assert.ok(await on.page.evaluate(() => document.getElementById("zc-rename").getBoundingClientRect().height) >= 44,
    "the account list keeps its height in a short window");
  assert.deepEqual(on.errors, []);
  await on.context.close();
});

test("the Google link button covers its pill and every account button shows a press", async () => {
  const session = JSON.stringify({ access_token: "access", refresh_token: "refresh", expires_at: Math.floor(Date.now() / 1000) + 3600,
    user_id: "u-1", first: "سالم", family: "العلي", providers: ["custom:zad-telegram"], complete: true });
  const { page, errors, context } = await appPage({ storage: { "zad:account": session }, rpc: {
    account_pull: { now: "2026-12-01T00:00:00Z", items: [] }, account_push: { ok: true, items: [] } } });
  const reply = (route, body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await context.route(/\/rpc\/account_me/, route => reply(route, { complete: true, name: "سالم العلي", providers: ["custom:zad-telegram"] }));
  /* بديل زر Google الرسمي: لا يصغر عن ٢٢٠×٤٤ كالحقيقي، ويُرسم بعد لحظة كإطاره. */
  await context.route(/accounts\.google\.com\/gsi\/client/, route => route.fulfill({ status: 200, contentType: "text/javascript", body: `
    window.google={accounts:{id:{initialize(){},renderButton(host){setTimeout(()=>{const b=document.createElement("div");
      b.id="fake-gsi";b.style.cssText="width:220px;height:44px;flex:none";host.appendChild(b);},50);}}}};` }));
  await page.goto(`${BASE}/`, { waitUntil: "load" });
  await page.click("#zt-menu-btn");
  await page.click("#zt-account");
  await page.waitForSelector("#fake-gsi");
  await page.waitForTimeout(400);
  const hits = await page.evaluate(() => {
    const r = document.querySelector(".zc-pill-wrap").getBoundingClientRect();
    return [[.15, .5], [.5, .5], [.85, .5]].map(([x, y]) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)?.id || "");
  });
  assert.deepEqual(hits, ["fake-gsi", "fake-gsi", "fake-gsi"], "a press anywhere on «ربط» reaches the Google button");
  const pressed = await page.evaluate(() => {
    const b = document.getElementById("zc-rename");
    b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    return b.classList.contains("zk-down");
  });
  assert.equal(pressed, true, "an account button shows a press");
  assert.deepEqual(errors, []);
  await context.close();
});

test("a Google account links Telegram from my account", async () => {
  const nonce = "abcdefabcdefabcdefabcdefabcdef12";
  let linked = false, linkBody = null, linkAuth = null, claims = 0;
  const session = JSON.stringify({ access_token: "access", refresh_token: "refresh", expires_at: Math.floor(Date.now() / 1000) + 3600,
    user_id: "u-1", first: "سالم", family: "العلي", providers: ["google"], complete: true });
  const { page, errors, context } = await appPage({ storage: { "zad:account": session }, rpc: {
    account_tg_start: nonce, account_pull: { now: "2026-12-01T00:00:00Z", items: [] }, account_push: { ok: true, items: [] } } });
  const reply = (route, body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await context.route(/\/functions\/v1\/telegram-idp\/claim/, route => reply(route, ++claims < 2 ? { ok: false, pending: true }
    : { ok: true, id_token: "tg.id.token", first: "Salem", last: "", memberships: [] }));
  await context.route(/\/auth\/v1\/token/, route => {
    const body = JSON.parse(route.request().postData());
    if (body.link_identity) { linkBody = body; linkAuth = route.request().headers().authorization; linked = true; }
    reply(route, { access_token: "access2", refresh_token: "refresh2", expires_in: 3600, user: { id: "u-1" } });
  });
  await context.route(/\/rpc\/account_me/, route => reply(route, { complete: true, name: "سالم العلي", providers: linked ? ["custom:zad-telegram", "google"] : ["google"] }));
  await page.goto(`${BASE}/`, { waitUntil: "load" });
  await page.click("#zt-menu-btn");
  await page.click("#zt-account");
  await page.click("#zc-link-tg");
  await page.waitForFunction(() => document.querySelectorAll(".zc-chip").length === 2, null, { timeout: 10000 });
  assert.deepEqual([linkBody.provider, linkBody.id_token, linkAuth], ["custom:zad-telegram", "tg.id.token", "Bearer access"]);
  assert.equal(await page.locator("#zc-link-tg").count(), 0, "no link button once Telegram is linked");
  assert.deepEqual(errors, []);
  await context.close();
});

/* تيليغرام لا يُختار في «التذكيرات» قبل أن يُربط بالحساب: معطّل، والمختار إشعارات التطبيق،
   وسطر يدل على ربطه. */
test("the Telegram reminder choice stays off until Telegram is linked to the account", async () => {
  const session = JSON.stringify({ access_token: "access", refresh_token: "refresh", expires_at: Math.floor(Date.now() / 1000) + 3600,
    user_id: "u-1", first: "سالم", family: "العلي", providers: ["google"], complete: true });
  const { page, errors, context } = await appPage({ storage: { "zad:account": session }, rpc: {
    account_pull: { now: "2026-12-01T00:00:00Z", items: [] }, account_push: { ok: true, items: [] },
    my_channel: { channel: "push", telegram: false, devices: 1, notify_via: "auto" },
    account_me: { complete: true, name: "سالم العلي", providers: ["google"] } } });
  await context.route(/\/functions\/v1\/push-config/, route => route.fulfill(json({ publicKey: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U" })));
  await page.goto(`${BASE}/`, { waitUntil: "load" });
  await page.click("#zt-menu-btn");
  await page.click("#zt-account");
  await page.waitForSelector('#zc-notify input[value="auto"]', { timeout: 5000 });
  assert.equal(await page.isDisabled('#zc-notify input[value="auto"]'), true, "Telegram cannot be chosen");
  assert.equal(await page.isChecked('#zc-notify input[value="push"]'), true, "app notifications stay chosen");
  assert.match(await page.textContent("#zc-notify"), /اربطه بحسابك أولًا/);
  assert.deepEqual(errors, []);
  await context.close();
});

/* من لا ختمة له يرى «التذكيرات» مطويًّا في سطر «أين تفضّل أن يصلك التذكير؟»، ويفتحه بضغطة. */
test("the reminders section is folded into one line for an account without khatmahs", async () => {
  const session = JSON.stringify({ access_token: "access", refresh_token: "refresh", expires_at: Math.floor(Date.now() / 1000) + 3600,
    user_id: "u-1", first: "سالم", family: "العلي", providers: ["google"], complete: true });
  const { page, errors, context } = await appPage({ storage: { "zad:account": session }, rpc: {
    account_pull: { now: "2026-12-01T00:00:00Z", items: [] }, account_push: { ok: true, items: [] }, khatmah_mine: [],
    my_channel: { channel: null, telegram: false, devices: 0, notify_via: "auto" },
    account_me: { complete: true, name: "سالم العلي", providers: ["google"] } } });
  await context.route(/\/functions\/v1\/push-config/, route => route.fulfill(json({ publicKey: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U" })));
  await page.goto(`${BASE}/`, { waitUntil: "load" });
  await page.click("#zt-menu-btn");
  await page.click("#zt-account");
  await page.waitForSelector("#zc-n-toggle", { timeout: 5000 });
  assert.equal(await page.$('#zc-notify input[name="zc-via"]'), null, "folded: no choices yet");
  await page.click("#zc-n-toggle");
  await page.waitForSelector('#zc-notify input[value="push"]', { timeout: 5000 });
  assert.equal(await page.isChecked('#zc-notify input[value="push"]'), false, "nothing chosen for someone with no reminder channel yet");
  assert.match(await page.textContent("#zc-notify"), /حين تنضم إلى ختمة/);
  assert.ok(await page.$("#zc-notify .zc-via.is-idle"), "a quiet look until there is a khatmah");
  await page.waitForTimeout(800);
  await page.click("#zc-n-toggle");
  await page.waitForFunction(() => !document.querySelector('#zc-notify input[name="zc-via"]'), null, { timeout: 3000 });
  assert.deepEqual(errors, []);
  await context.close();
});

test("notifications: a red dot for news, short cards by day, a tap shows it in full, delete, and a push tap opens it", async () => {
  const session = JSON.stringify({ access_token: "access", refresh_token: "refresh", expires_at: Math.floor(Date.now() / 1000) + 3600,
    user_id: "u-1", first: "سالم", family: "العلي", providers: ["custom:zad-telegram"], complete: true });
  const now = Date.now(), ago = ms => new Date(now - ms).toISOString();
  const ID = n => `00000000-0000-4000-8000-00000000000${n}`;
  const items = [
    { id: ID(1), kind: "message", code: "abcdef", khatmahTitle: "ختمة العائلة", title: "ختمة العائلة", body: "السلام عليكم،\nنرجو إنهاء الأجزاء قبل الجمعة.", at: ago(5 * 60e3), read: false },
    { id: ID(2), kind: "reminder", code: "abcdef", khatmahTitle: "ختمة العائلة", title: "تذكير بالجزء ١٢",
      body: "السلام عليكم يا سالم\n\n• الجزء ١٢\n  📖 يمكنكم قراءة هذا الجزء من [[هنا|https://elsewhere.example/quran-read/?juz=12]]", at: ago(3 * 3600e3), read: true },
    { id: ID(3), kind: "ended", code: "zzzzzz", khatmahTitle: "ختمة رمضان", title: "انتهت ختمة رمضان", body: "شكرًا لكل من شارك.", at: ago(30 * 3600e3), read: true }
  ];
  const reads = [], deletes = [];
  const open = async (path = "/", { guest = false } = {}) => {
    const app = await appPage({ storage: guest ? {} : { "zad:account": session }, rpc: {
      account_pull: { now: "2026-12-01T00:00:00Z", items: [] }, account_push: { ok: true, items: [] }, account_time_zone: true,
      khatmah_mine: [], inbox_unread: { count: 1, latest: items[0].at } } });
    const reply = (route, body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    await app.context.route(/\/rpc\/inbox_list/, route => reply(route, { unread: 1, items }));
    await app.context.route(/\/rpc\/inbox_delete/, route => { deletes.push(JSON.parse(route.request().postData()).p_id); return reply(route, 0); });
    await app.context.route(/\/rpc\/inbox_read/, route => { reads.push(JSON.parse(route.request().postData()).p_id); return reply(route, 0); });
    await app.page.goto(`${BASE}${path}`, { waitUntil: "load" });
    return app;
  };

  /* زائر بلا حساب: لا بند ولا نقطة. */
  const guest = await open("/", { guest: true });
  await guest.page.waitForTimeout(400);
  assert.equal(await guest.page.isHidden("#zt-menu-dot"), true);
  assert.equal(await guest.page.evaluate(() => getComputedStyle(document.querySelector("#zt-hijri + .zt-dot")).position), "static",
    "the date separator keeps its own look");
  await guest.page.click("#zt-menu-btn");
  assert.equal(await guest.page.isHidden("#zt-inbox"), true, "the item needs an account");
  await guest.context.close();

  const app = await open();
  await app.page.waitForSelector("#zt-menu-dot:not([hidden])");
  await app.page.click("#zt-menu-btn");
  await app.page.click("#zt-inbox");
  await app.page.waitForSelector("#zn-screen .zn-card[data-id]");
  const days = await app.page.$$eval("#zn-screen .zn-day", h => h.map(x => x.textContent));
  assert.ok(days.length >= 2 && ["اليوم", "أمس"].includes(days[0]), `cards grouped by day: ${days}`);
  assert.equal(await app.page.locator("#zn-screen .zn-card.is-new").count(), 1);
  assert.equal(await app.page.innerText(".zn-card.zn-message .zn-title"), "رسالة من ختمة «ختمة العائلة»", "a message is titled by its khatmah");
  await app.page.waitForSelector("#zt-menu-dot[hidden]", { state: "attached" });
  /* الضغط يعرض الإشعار كاملًا، والرجوع يعيد إلى القائمة. */
  await app.page.click(".zn-card.zn-message");
  await app.page.waitForSelector(".zn-detail");
  assert.match(await app.page.innerText(".zn-detail-body"), /السلام عليكم،\nنرجو إنهاء الأجزاء قبل الجمعة\./);
  assert.ok(reads.includes(ID(1)), "reading it marks it read");
  await app.page.click("#zn-back");
  await app.page.waitForSelector(".zn-card.zn-message:not(.is-new)");
  /* التذكير بنصّ تيليغرام: البطاقة بلا علامات الرابط، والرابط في الإشعار كاملًا داخل التطبيق. */
  assert.doesNotMatch(await app.page.innerText(".zn-card.zn-reminder .zn-text"), /\[\[|elsewhere/);
  await app.page.click(".zn-card.zn-reminder");
  await app.page.waitForSelector(".zn-detail .zn-link");
  assert.equal(await app.page.getAttribute(".zn-detail .zn-link", "href"), "/quran-read/?juz=12", "links stay on this site");
  await app.page.waitForTimeout(750); /* حماية الضغطة المزدوجة على زر الرجوع نفسه */
  await app.page.click("#zn-back");
  await app.page.waitForSelector(".zn-card.zn-reminder");
  /* «انتهت»: لا زر لفتح ختمة، والحذف يعيد إلى القائمة بدونها. */
  await app.page.click(".zn-card.zn-ended");
  await app.page.waitForSelector(".zn-detail");
  assert.equal(await app.page.locator("#zn-open").count(), 0);
  await app.page.click("#zn-del");
  await app.page.waitForSelector(".zn-card.zn-message");
  assert.equal(await app.page.locator(".zn-card.zn-ended").count(), 0);
  assert.deepEqual(deletes, [ID(3)]);
  /* «افتح الختمة» من الإشعار */
  await app.page.click(".zn-card.zn-message");
  await app.page.click("#zn-open");
  await app.page.waitForFunction(() => location.hash.includes("abcdef"));
  assert.equal(await app.page.isHidden("#zn-screen"), true);
  assert.deepEqual(app.errors, []);
  await app.context.close();

  /* ضغطة على إشعار التطبيق: تفتح الصفحة على بطاقته، ويُحذف المعرّف من العنوان. */
  reads.length = 0;
  const push = await open(`/?inbox=${ID(1)}`);
  await push.page.waitForSelector(".zn-detail.zn-message");
  assert.equal(new URL(push.page.url()).searchParams.has("inbox"), false);
  await push.page.waitForTimeout(300);
  assert.ok(reads.includes(ID(1)), "opening it from the phone reads it");
  assert.deepEqual(push.errors, []);
  await push.context.close();
});

/* تبسيط المشغّل: لا «قائمة تشغيل» ولا تكرار في إعداداته. زر التحفيظ فيه يفتح الجلسة، وسور القائمة
   القديمة تُنقل إلى آخر المفضلة مرة واحدة. */
test("the player opens memorization for repeats, and an old playlist moves into favorites once", async () => {
  const { page, errors, context } = await appPage({ storage: {
    "zad:listen:favorites-v1": JSON.stringify([36, 67]),
    "zad:player:queue:v1": JSON.stringify({ items: [{ id: "a", s: 18 }, { id: "b", s: 67 }, { id: "c", s: 112 }] }),
  } });
  try {
    await page.goto(BASE + "/quran-read/?page=3");
    await page.locator('.page[data-page="3"] .word.end').first().waitFor();
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("zad:listen:favorites-v1"))), [36, 67, 18, 112]);
    assert.equal(await page.evaluate(() => localStorage.getItem("zad:player:queue:v1")), null);
    for (const id of ["queueBtn", "queueToggle", "audioSettings"]) assert.equal(await page.locator("#" + id).count(), 0, id);
    await page.evaluate(() => document.body.classList.add("player-on", "player-expanded"));
    await page.locator("#playerMemorize").click();
    await page.locator(".backdrop", { hasText: "جلسة التحفيظ" }).locator("#mzStart").waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/* الروايات في المشغّل: نافذة القرّاء فيها صف الروايات ثم قرّاء الرواية. في المصحف اختيار قارئ رواية
   يغيّر رواية المصحف معه، واختيار قارئ حفص يعيده إلى حفص. */
test("the reader's reciter sheet picks a riwaya and its reciter, and the mushaf follows the recitation", async () => {
  const { page, errors, context } = await readerPage();
  try {
    await page.goto(BASE + "/quran-read/?page=3");
    await page.locator('.page[data-page="3"] .word.end').first().waitFor();
    await page.evaluate(() => document.body.classList.add("player-on", "player-expanded"));
    await page.locator("#panelQariBtn").click();
    const sheet = page.locator(".zl-sheet");
    assert.equal(await sheet.locator(".zl-rchip").count(), 20);
    assert.equal(await sheet.locator('.zl-rchip[aria-selected="true"] b').innerText(), "حفص");
    await sheet.locator('.zl-rchip[data-rw="warsh"]').click();
    const row = sheet.locator('.zl-qrow[data-qari="riwaya:warsh"]');
    await row.waitFor();
    assert.match(await row.innerText(), /الحصري[\s\S]*برواية ورش/);
    await row.click();
    await page.waitForFunction(() => document.documentElement.dataset.riwaya === "warsh" && /برواية ورش/.test(document.getElementById("qariName").textContent));
    await page.locator("#panelQariBtn").click();
    assert.equal(await sheet.locator('.zl-rchip[aria-selected="true"]').getAttribute("data-rw"), "warsh");
    await sheet.locator('.zl-rchip[data-rw="hafs"]').click();
    await sheet.locator('.zl-qrow[data-qari="Husary_128kbps"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.riwaya === "hafs" && /الحصري/.test(document.getElementById("qariName").textContent) && !/برواية/.test(document.getElementById("qariName").textContent));
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/* في تبويب الاستماع يُختار قارئ الرواية دون أن يتغيّر المصحف، وزر التنزيل معطّل معه؛
   و«اقرأ مع التلاوة» يفتح المصحف بروايته. */
test("the listen tab picks a riwaya reciter without touching the mushaf, and read-along opens the mushaf in that riwaya", async () => {
  const { page, errors, context } = await readerPage();
  try {
    await page.goto(BASE + "/quran-listen/?from=zad", { waitUntil: "load" });
    await page.waitForSelector(".zl-row-main");
    await page.locator(".zl-qari").click();
    await page.locator('.zl-sheet .zl-rchip[data-rw="qalun"]').click();
    await page.locator('.zl-sheet .zl-qrow[data-qari="riwaya:qalun"]').click();
    await page.waitForFunction(() => /الحصري/.test(document.querySelector(".zl-qari-name").textContent));
    assert.equal(await page.evaluate(() => document.documentElement.dataset.riwaya), "hafs");
    await page.waitForFunction(() => document.querySelector(".zl-dl").disabled && document.querySelector(".zl-row-dl").disabled);
    await page.locator(".zl-read").click();
    await page.waitForFunction(() => document.documentElement.dataset.riwaya === "qalun" && !document.querySelector(".zad-listen"));
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/* «المنزّلة»: زر «حذف» لكل سورة، يحذف تنزيلها بعد التأكيد فتختفي من القائمة. */
test("a downloaded surah can be deleted from the downloaded list", async () => {
  const { page, errors, context } = await readerPage();
  try {
    await page.goto(BASE + "/quran-listen/?from=zad", { waitUntil: "load" });
    await page.waitForSelector(".zl-row-main");
    const url = "https://audio.test/husary/112.mp3";
    await page.evaluate(async url => {
      await (await caches.open("zad-audio-v1")).put(url, new Response("x"));
      localStorage.setItem("zad:qcf4:audio-offline-v1", JSON.stringify({ "Husary_128kbps:112": { version: 2, key: "Husary_128kbps:112", reciterId: "Husary_128kbps", surah: 112, urls: [url], ownedUrls: [url], sharedUrls: [], resources: [{ url, kind: "audio" }] } }));
    }, url);
    await page.locator('.zl-seg [data-tab="d"]').click();
    await page.locator('.zl-row[data-surah="112"] .zl-row-del').click();
    await page.locator(".backdrop .audio-offline-actions .delete").click();
    await page.waitForFunction(() => /لا توجد سور منزّلة بعد/.test(document.querySelector(".zl-list").textContent));
    assert.equal(await page.evaluate(async url => !!(await (await caches.open("zad-audio-v1")).match(url)), url), false);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

/* في الشاشات الكبيرة ترتفع حروف السطر الأدنى فوق صندوق كلمتها وتغطي أسفل كلمات السطر الذي
   فوقه؛ الضغطة هناك كانت تحدد الآية التالية. الضغطة تُنسب إلى الكلمة التي يحويها صندوقها. */
test("on a laptop-sized window a click low on a word selects that word's own ayah", async () => {
  const { page, errors, context } = await appPage({ profile: { viewport: { width: 742, height: 1040 } } });
  try {
    await page.goto(BASE + "/quran-read/?page=107");
    await page.locator('.page[data-page="107"] .word').first().waitFor();
    await page.waitForTimeout(600);
    /* كلمة ليست ملوّنة ولا رقم آية، وتحتها سطر من آية أخرى. */
    const probe = await page.evaluate(() => {
      const words = [...document.querySelectorAll('.page[data-page="107"] .word:not(.gharib):not(.end)')];
      for (const w of words) {
        const r = w.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height * 0.85;
        const under = document.elementFromPoint(x, y)?.closest(".word");
        if (under && under !== w && under.dataset.ayah !== w.dataset.ayah) return { x, y, ayah: w.dataset.ayah, covered: true };
      }
      const w = words[0], r = w.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height * 0.85, ayah: w.dataset.ayah, covered: false };
    });
    await page.mouse.click(probe.x, probe.y);
    await page.waitForFunction(() => document.querySelector('.page[data-page="107"] [data-ayah].selected'));
    const selected = await page.evaluate(() => [...new Set([...document.querySelectorAll('.page[data-page="107"] [data-ayah].selected')].map(x => x.dataset.ayah))]);
    assert.deepEqual(selected, [probe.ayah]);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
