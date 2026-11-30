/* ملفات JSON المحفوظة مضغوطة (‎.json.gz): تبقى مضغوطة على الجهاز كما نزلت، وتُفك عند القراءة.
   المتصفح يفكها بنفسه (DecompressionStream)، وللمتصفحات الأقدم (iOS قبل 16.4) مكتبة fflate.
   وإن وصل الملف مفكوكًا (أرسله الخادم بترميز gzip ففكه المتصفح) يُقرأ كما هو. */
import { gunzipSync } from "fflate";

export async function fetchGzJson(url, init) {
  const r = await fetch(url, init);
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf[0] !== 0x1f || buf[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(buf));
  if (typeof DecompressionStream === "function") {
    const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
    return JSON.parse(await new Response(stream).text());
  }
  return JSON.parse(new TextDecoder().decode(gunzipSync(buf)));
}

/** في صفحات مصحف القراءات: السطر أو بيانات الخلاف المطابقة لرواية قبلها تُحفظ اسمَ تلك الرواية. */
export function deref(map, key, sub) {
  if (!map) return undefined;
  let v = sub === undefined ? map[key] : map[key] && map[key][sub];
  for (let n = 0; typeof v === "string" && n < 20; n++) v = sub === undefined ? map[v] : map[v] && map[v][sub];
  return typeof v === "string" ? undefined : v;
}
