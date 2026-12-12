// يبني طبقة الغريب في القارئ (رواية حفص) من «السراج في بيان غريب القرآن» للخضيري.
//   node scripts/build-gharib.mjs           يكتب data/gharib/pages/NNN.json وتقرير ما لم يُطابق
//   node scripts/build-gharib.mjs --check   يتأكد أن الملفات المولّدة مطابقة لمصدرها، ويفشل إن لم تكن
//
// المصدر data/gharib-src/siraj.json.gz (يجلبه scripts/fetch-siraj.mjs): لكل آية عبارات الغريب كما في
// الكتاب، كل عبارة [نصها، معناها]. نص العبارة إملائي مشكول («خَتَمَ اللهُ»)، فتُربط بكلمات الآية في
// hafs.json بمقارنة الرسم الإملائي (rasm_imlai) بعد حذف التشكيل وتوحيد الألف والياء والتاء والهمزات.
// العبارة تطابق كلمات متتالية في آيتها؛ وإن تكررت في الآية أُخذ أول موضع لم يُستعمل.
// وفي المصدر عبارات مسجّلة على آية قريبة من آيتها (مثل «بروح القدس» على 2:78 وهي في 2:87)، فما لم
// يُطابق في آيته يُبحث عنه فيما حولها من سورتها (عشر آيات قبلها وبعدها)، ويُكتب في التقرير أنه نُقل.
// وما لم يُطابق أصلًا لا يُلوَّن، ويُكتب في data/gharib-src/unmatched.json للمراجعة.
//
// الناتج لكل صفحة: {source, items: [[أول gi، آخر gi، نص العبارة، معناها، «سورة:آية»]…]} بترتيب المصحف.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data/gharib/pages');
const REPORT = path.join(ROOT, 'data/gharib-src/unmatched.json');
const CHECK = process.argv.includes('--check');
const read = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const pad = p => String(p).padStart(3, '0');
const fail = m => { console.error('build-gharib: ' + m); process.exit(1); };

const SRC = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'data/gharib-src/siraj.json.gz'))));
const H = read('data/mushaf-src/hafs.json');
const I = read('data/words/index.json');
const N = H.words.length;

/* الرسم المقارَن: حروف بلا تشكيل، والألف بأشكالها ألف، والهمزات على كراسيها حرفها، والتاء المربوطة هاء،
   والألف المقصورة ياء. ثم «الهيكل» يحذف حروف المد (ا و ي) أيضًا لما يختلف رسمه بين المصحف والإملاء
   (الرحمن/الرحمان، داود/داوود). */
const norm = t => String(t || '')
  .replace(/[ؐ-ًؚ-ٰٟۖ-ۭـ]/g, '')
  .replace(/[ٱأإآ]/g, 'ا').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[^ء-ي ]/g, '').trim();
const skel = t => norm(t).replace(/[اويء]/g, '');

// كلمات كل آية بأرقامها
const ayahWords = new Map();
{
  const starts = [...H.ayah_starts, N];
  let ai = 0;
  for (const s of H.surahs) for (let a = 1; a <= s.ayah_count; a++, ai++) {
    const gis = [];
    for (let g = starts[ai]; g < starts[ai + 1]; g++) gis.push(g);
    ayahWords.set(`${s.number}:${a}`, gis);
  }
}
const wordForm = g => H.rasm_imlai[g] || H.words[g];
const pageOf = g => { let lo = 0, hi = 603; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (I.page_starts[m] <= g) lo = m; else hi = m - 1; } return lo + 1; };

/* موضع العبارة في كلمات الآية: كلماتها كلها متتالية، بالرسم ثم بالهيكل. وتُقبل العبارة مكتوبة كلمتين وهي
   في المصحف كلمة واحدة («يا ويلتى» = «يَٰوَيۡلَتَىٰٓ»، «لو ما» = «لَّوۡمَا»)، وبادئةٌ منها من كلمتين فأكثر إن
   طالت العبارة بكلمة تفسيرية. ولا تُقبل كلمة واحدة من عبارة أطول: تطابق في غير موضعها. */
const skelEnd = t => skel(t).replace(/ت(?= |$)/g, 'ه');   // «غيابت» في الرسم = «غيابة»
function locate(phrase, gis, used) {
  const toks = norm(phrase).split(/\s+/).filter(Boolean);
  if (!toks.length) return null;
  for (const f of [norm, skelEnd]) {
    const want = toks.map(t => f(t));
    const have = gis.map(g => f(wordForm(g)).replace(/\s+/g, ''));
    const free = (i, len) => { for (let j = 0; j < len; j++) if (used.has(gis[i + j])) return false; return true; };
    const same = (h, w) => h === w || (w.length >= 3 && h.endsWith(w) && h.length - w.length <= 2);
    for (let len = want.length; len >= Math.min(2, want.length); len--) {
      for (let i = 0; i + len <= have.length; i++) {
        let ok = true;
        for (let j = 0; j < len && ok; j++) ok = same(have[i + j], want[j]);
        if (ok && free(i, len)) return [gis[i], gis[i + len - 1]];
      }
    }
    if (want.length > 1) {
      const joined = want.join('');
      for (let i = 0; i < have.length; i++) for (let len = 1; len <= 2 && i + len <= have.length; len++)
        if (same(have.slice(i, i + len).join(''), joined) && free(i, len)) return [gis[i], gis[i + len - 1]];
    }
  }
  return null;
}

const pages = new Map();
const unmatched = [], moved = [];
const usedMap = new Map();
const usedBy = k => { if (!usedMap.has(k)) usedMap.set(k, new Set()); return usedMap.get(k); };
let total = 0, matched = 0;
for (const [k, list] of Object.entries(SRC.ayahs)) {
  const gis = ayahWords.get(k);
  if (!gis) fail('آية غير معروفة ' + k);
  const used = usedBy(k);
  for (const [text, meaning] of list) {
    total++;
    let at = k, hit = locate(text, gis, used) || locate(text, gis, new Set());   // تتداخل عبارتان في كلمة: تُقبل
    if (!hit) {
      const [su, a] = k.split(':').map(Number);
      const tries = [];
      for (let d = 1; d <= 10; d++) tries.push(`${su}:${a + d}`, `${su}:${a - d}`);
      /* وفي أواخر المصحف عبارات مسجّلة على سورة قبل سورتها بواحدة أو اثنتين، برقم الآية نفسه أو قريب منه
         («قد أفلح من تزكى» على 86:14 وهي 87:14، و«لكنود» على 98:6 وهي 100:6). */
      for (const ds of [1, 2, 3, -1, -2]) for (const da of [0, 1, -1, 2, -2]) tries.push(`${su + ds}:${a + da}`);
      for (const kk of tries) {
        const near = ayahWords.get(kk);
        if (near && (hit = locate(text, near, usedBy(kk)))) { at = kk; break; }
      }
      if (hit) moved.push([k, at, text]);
    }
    if (!hit) { unmatched.push([k, text, meaning]); continue; }
    matched++;
    for (let g = hit[0]; g <= hit[1]; g++) usedBy(at).add(g);
    const p = pageOf(hit[0]);
    if (!pages.has(p)) pages.set(p, []);
    pages.get(p).push([hit[0], hit[1], text, meaning, at]);
  }
}

const source = 'السراج في بيان غريب القرآن — محمد بن عبد العزيز الخضيري';
const files = new Map();
for (let p = 1; p <= 604; p++) {
  const items = (pages.get(p) || []).sort((a, b) => a[0] - b[0]);
  files.set(path.join(OUT, pad(p) + '.json'), JSON.stringify({ format: 1, page: p, source, columns: ['gi_from', 'gi_to', 'text', 'meaning', 'ayah'], items }));
}
files.set(REPORT, JSON.stringify({
  note: 'unmatched: عبارات من «السراج» لم تُطابق كلمات آيتها ولا ما حولها، فلا تُلوَّن [الآية، العبارة، المعنى]. moved: عبارات مسجّلة في المصدر على آية ووُجدت في آية قريبة [آية المصدر، الآية التي وُجدت فيها، العبارة].',
  count: unmatched.length, items: unmatched, moved }, null, 1));

if (CHECK) {
  for (const [f, body] of files) if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== body) fail('غير مطابق: ' + path.relative(ROOT, f) + ' (شغّل node scripts/build-gharib.mjs)');
  console.log('gharib: مطابق');
} else {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [f, body] of files) fs.writeFileSync(f, body);
  console.log(`gharib: ${matched}/${total} عبارة طوبقت (${(100 * matched / total).toFixed(1)}%)، منها ${moved.length} في آية قريبة، و${unmatched.length} للمراجعة`);
}
