/* صفحة مصحف القراءات كما تُحفظ في المستودع وتُنزَّل: أصغر ما يمكن دون تغيير في الرسم.
   1. السطر المطابق لسطر رواية قبلها في الصفحة نفسها يُحفظ اسمَ تلك الرواية (نصًّا) بدل تكراره:
      البزي وقنبل، وهشام وابن ذكوان ورويس وروح، وغيرهم كثيرًا ما تتطابق سطورهم.
      وكذلك بيانات الخلاف لكل رواية (F وS وU وW وAM): المطابق يُحفظ اسمَ الرواية.
      القارئ يتبع الاسم حتى يصل إلى السطر نفسه (resolveRef في engines/digitalkhatt.mjs).
   2. يُحذف ما لا يقرؤه التطبيق: نص كلمات حفص (data.hafs) ونصوص بطاقات القراءات (data.cards،
      والبطاقة تأخذها من data/qiraat) ورؤوس الآي المكررة (data.AY).
   3. يُحفظ الملف مضغوطًا (‎.json.gz)، ويُفك ضغطه عند فتح الصفحة (src/reader/gz-json.mjs).
      فيبقى على الجهاز مضغوطًا كما نزل. */
import zlib from "node:zlib";

export function compactPage(p) {
  const out = { ...p, lines: { hafs: p.lines.hafs }, data: { ...p.data } };
  const order = Object.keys(p.lines).filter(r => r !== "hafs");
  const seen = [];
  for (const r of order) {
    const own = p.lines[r];
    if (!own || Array.isArray(own)) { out.lines[r] = own; continue; }
    const mine = {};
    for (const [li, line] of Object.entries(own)) {
      const key = JSON.stringify(line), same = seen.find(([, L]) => L[li] === key);
      mine[li] = same ? same[0] : line;
    }
    out.lines[r] = mine;
    seen.push([r, Object.fromEntries(Object.entries(own).map(([li, l]) => [li, JSON.stringify(l)]))]);
  }
  for (const f of ["F", "S", "U", "W", "AM"]) {
    const src = p.data[f];
    if (!src) continue;
    const dst = {}, keys = {};
    for (const [r, v] of Object.entries(src)) {
      const key = JSON.stringify(v), same = Object.entries(keys).find(([, k]) => k === key);
      dst[r] = same && key.length > 8 ? same[0] : v;
      if (!(same && key.length > 8)) keys[r] = key;
    }
    out.data[f] = dst;
  }
  delete out.data.hafs;
  delete out.data.cards;
  delete out.data.AY;
  out.format = 2;
  return out;
}

export const gzipJson = obj => zlib.gzipSync(Buffer.from(JSON.stringify(obj)), { level: 9, mtime: 0 });

/** القراءة العكسية للاختبارات وأدوات المراجعة: يفك الضغط ويتبع الأسماء إلى سطورها. */
export function readCompact(buf) {
  const P = JSON.parse(zlib.gunzipSync(buf));
  for (const [r, own] of Object.entries(P.lines)) {
    if (r === "hafs" || !own || Array.isArray(own)) continue;
    for (const li of Object.keys(own)) { let L = own[li]; while (typeof L === "string") L = P.lines[L][li]; own[li] = L; }
  }
  for (const f of ["F", "S", "U", "W", "AM"]) {
    const src = P.data[f];
    if (src) for (const r of Object.keys(src)) { let v = src[r]; while (typeof v === "string") v = src[v]; src[r] = v; }
  }
  return P;
}
