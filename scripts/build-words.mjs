// يبني الفهرس الموحّد للكلمات وطبقة المعنى والإعراب والتصريف.
//   node scripts/build-words.mjs           يكتب data/words/
//   node scripts/build-words.mjs --check   يتأكد أن الملفات المولّدة مطابقة، ويفشل إن لم تكن
//
// المعرّف الموحّد لكل كلمة هو رقمها العام gi في data/mushaf-src/hafs.json (0..77431).
// الربط بكل مصدر آخر بترتيب الكلمة داخل آيتها، لأن عدد كلمات كل آية واحد في المصادر الثلاثة
// (يتحقق منه هذا البرنامج ويفشل إن اختلف):
//   - مركز تفسير: مفتاحه سورة:آية:رقم الكلمة. رقمه يخالف الترتيب في فواتح السور وحدها
//     (2:1 «الٓمٓ» رقمها 5)، فتُحفظ هذه في center_wno.
//   - QCF V4 (القارئ الحالي): الصفحة والسطر وموضع الكلمة في words[] كما في data/qcf-v4/pages.
//     علامة السجدة (#1969) ليست كلمة فتُتخطّى، وفي موضعين يختلف التقسيم (QCF_SPLIT أدناه).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data/words');
const CHECK = process.argv.includes('--check');
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const pad = (p) => String(p).padStart(3, '0');
const fail = (m) => { console.error('build-words: ' + m); process.exit(1); };

const H = read('data/mushaf-src/hafs.json');
const N = H.words.length;

// مفتاح الآية لكل كلمة
const ayahOf = new Array(N);
{
  const starts = [...H.ayah_starts, N];
  let ai = 0;
  for (const s of H.surahs) for (let a = 1; a <= s.ayah_count; a++, ai++)
    for (let g = starts[ai]; g < starts[ai + 1]; g++) ayahOf[g] = `${s.number}:${a}`;
  if (ai !== H.ayah_starts.length) fail('عدد الآيات في hafs.json غير متسق');
}
const hafsByAyah = new Map();
for (let g = 0; g < N; g++) {
  const k = ayahOf[g];
  if (!hafsByAyah.has(k)) hafsByAyah.set(k, []);
  hafsByAyah.get(k).push(g);
}

// صفحة المصحف المرسوم
const page = new Array(N);
for (let p = 1; p <= 604; p++)
  for (const t of read(`data/mushaf/pages/${pad(p)}.json`).tokens) if (t[0] >= 0) page[t[0]] = p;

// QCF V4
// موضعان يختلف فيهما تقسيم الكلمات عن hafs.json (at = ترتيب الكلمة في الآية من 0):
//   15:7  «لَّوۡمَا» كلمة واحدة في hafs.json، ومحرفان في QCF («لَّوْ» «مَا»): الثاني في qcf_extra.
//   37:130 «إِلۡ» «يَاسِينَ» كلمتان في hafs.json، ومحرف واحد في QCF: تشيران إليه كلتاهما.
const QCF_SPLIT = { '15:7': { at: 0, qcf: +1 }, '37:130': { at: 2, qcf: -1 } };
const qcfExtra = {};
const qcf = new Array(N);
{
  const byAyah = new Map();
  for (let p = 1; p <= 604; p++) {
    read(`data/qcf-v4/pages/${pad(p)}.json`).lines.forEach((l, li) => (l.words || []).forEach((w, wi) => {
      if (w.type !== 'word' || w.text === '#1969') return;
      if (!byAyah.has(w.verse_key)) byAyah.set(w.verse_key, []);
      byAyah.get(w.verse_key).push([p, li, wi]);
    }));
  }
  for (const [k, gs] of hafsByAyah) {
    let q = byAyah.get(k) || [];
    const fix = QCF_SPLIT[k];
    if (fix) {
      if (q.length !== gs.length + fix.qcf) fail(`QCF ${k}: الاستثناء الموثّق لم يعد ينطبق`);
      if (fix.qcf > 0) { qcfExtra[gs[fix.at]] = q[fix.at + 1]; q = q.filter((_, i) => i !== fix.at + 1); }
      else q = [...q.slice(0, fix.at + 1), q[fix.at], ...q.slice(fix.at + 1)];
    }
    if (q.length !== gs.length) fail(`QCF ${k}: ${q.length} كلمة، وفي hafs.json ${gs.length}`);
    gs.forEach((g, i) => { qcf[g] = q[i]; });
  }
}

// مركز تفسير
const center = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'data/words-src/center-words.json.gz'))));
const COL = Object.fromEntries(center.columns.map((c, i) => [c, i]));
const centerRow = new Array(N);
const centerWno = {};
{
  const byAyah = new Map();
  for (const r of center.rows) {
    const k = `${r[COL.surah]}:${r[COL.ayah]}`;
    if (!byAyah.has(k)) byAyah.set(k, []);
    byAyah.get(k).push(r);
  }
  for (const [k, gs] of hafsByAyah) {
    const rs = (byAyah.get(k) || []).sort((a, b) => a[COL.word] - b[COL.word]);
    if (rs.length !== gs.length) fail(`مركز تفسير ${k}: ${rs.length} كلمة، وفي hafs.json ${gs.length}`);
    gs.forEach((g, i) => {
      centerRow[g] = rs[i];
      if (rs[i][COL.word] !== i + 1) centerWno[g] = rs[i][COL.word];
    });
  }
  if (center.rows.length !== N) fail(`صفوف المركز ${center.rows.length} لا ${N}`);
}

const ATTR = {
  source: 'مركز تفسير للدراسات القرآنية — قاعدة بيانات القرآن الكريم (quran.db)',
  license: 'CC BY 4.0',
  sha256: center.sha256,
};

const files = new Map();
const json = (o) => JSON.stringify(o) + '\n';

// الفهرس: مصفوفات بطول عدد الكلمات، الموضع فيها هو gi
const qcfPageDiff = {};
for (let g = 0; g < N; g++) if (qcf[g][0] !== page[g]) qcfPageDiff[g] = qcf[g][0];
files.set('index.json', json({
  format: 1,
  count: N,
  note: 'الموضع في كل مصفوفة هو رقم الكلمة العام gi في hafs.json. مفتاح المركز = آية الكلمة + (center_wno[gi] أو ترتيبها في الآية). صفحة QCF هي page إلا ما في qcf_page.',
  page_starts: H.page_starts,
  surah_starts: H.surah_starts,
  surah_names: H.surahs.map(s => s.name_ar),
  center_wno: centerWno,
  qcf_page: qcfPageDiff,
  qcf_line: qcf.map((q) => q[1]),
  qcf_word: qcf.map((q) => q[2]),
  qcf_extra: qcfExtra,
}));

// المتشابهات (QUL «Mutashabihat ul Quran»). مواضع QUL بترتيب الكلمة في الآية على تقسيم QCF
// (15:7 فيها ثماني كلمات)، فتُحوَّل إلى gi عبر ترتيب محارف QCF في كل آية.
// المواضع من الحقل ayah وحده. الحقل source لا يُستعمل: في 66 عبارة لا يطابق موضعه أيًّا من
// مواضعها (مثل 7138: مصدرها 48:24 من 17 إلى 21، والآية 19 كلمة، وموضعها في القائمة 15–19).
const QUL_FIX = {
  // 48:10 خمس وعشرون كلمة، والعبارة «يؤتيه أجرا عظيما» تنتهي عند «عَظِيمࣰا» (25) كما في مصدرها 4:74.
  '4970 48:10 23-27': [23, 25],
};
const qcfToGi = new Map(); // `${s}:${a}` -> لكل محرف QCF بالترتيب: كلمات hafs.json التي يمثلها
for (const [k, gs] of hafsByAyah) {
  const list = [];
  for (const g of gs) {
    const last = list[list.length - 1];
    const same = last && qcf[last[0]].every((v, i) => v === qcf[g][i]);
    if (same) last.push(g); // محرف واحد لكلمتين (37:130)
    else list.push([g]);
    if (qcfExtra[g]) list.push([g]); // محرف ثانٍ للكلمة نفسها (15:7)
  }
  qcfToGi.set(k, list);
}
const mutashabihat = {};
{
  const P = read('data/words-src/qul-mutashabihat/phrases.json');
  const span = (id, k, f, t) => {
    const fix = QUL_FIX[`${id} ${k} ${f}-${t}`];
    if (fix) [f, t] = fix;
    const list = qcfToGi.get(k);
    if (!list || f < 1 || t > list.length || f > t) fail(`المتشابهات ${id}: ${k} ${f}-${t} خارج الآية`);
    return [list[f - 1][0], list[t - 1][list[t - 1].length - 1]];
  };
  for (const [id, p] of Object.entries(P)) {
    const occ = [];
    for (const [k, spans] of Object.entries(p.ayah)) for (const [f, t] of spans) occ.push(span(id, k, f, t));
    occ.sort((a, b) => a[0] - b[0]);
    mutashabihat[id] = occ;
  }
}
// نص كل كلمة في المواضع وموضع كل عبارة، لتُعرض المواضع دون فتح صفحاتها.
const mutWords = {}, mutAt = {};
for (const occ of Object.values(mutashabihat)) for (const [a, b] of occ) {
  for (let g = a; g <= b; g++) mutWords[g] = H.words[g];
  const [s, ay] = ayahOf[a].split(':').map(Number);
  mutAt[a] = [page[a], s, ay];
}
files.set('mutashabihat.json', json({
  format: 2,
  source: 'ترتيل (Tarteel) — مكتبة QUL، «Mutashabihat ul Quran»',
  note: 'لكل عبارة (برقمها في QUL) مواضعها كلها مرتبة، كل موضع [أول gi، آخر gi] في hafs.json. words: نص كل كلمة فيها، at: لأول كلمة في كل موضع [الصفحة، السورة، الآية].',
  phrases: mutashabihat,
  words: mutWords,
  at: mutAt,
}));

// طبقة المعنى والإعراب والتصريف: ملف لكل صفحة
for (let p = 1; p <= 604; p++) {
  const words = [];
  for (let g = 0; g < N; g++) if (page[g] === p) {
    const r = centerRow[g];
    words.push([g, H.words[g], r[COL.meaning], r[COL.irab], r[COL.sarf]]);
  }
  files.set(`pages/${pad(p)}.json`, json({ format: 1, page: p, ...ATTR, columns: ['gi', 'text', 'meaning', 'irab', 'sarf'], words }));
}

// الجذور للبحث بالجذر: «من مادة: (قول)» في تصريف المركز. لكل جذر الآيات التي فيها كلمة منه،
// كل آية [السورة، الآية، الصفحة، عدد كلماته منها في الآية]، بترتيب المصحف.
const D = '[\\u064B-\\u0652]*';
const ROOT_RE = new RegExp(`م${D}ا${D}د${D}ة${D}:\\s*\\(([^)]+)\\)`);
const normRoot = t => t.replace(/[\u064B-\u0652\u0670\s]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي');
const roots = {};
for (let g = 0; g < N; g++) {
  const r = centerRow[g];
  const m = r && r[COL.sarf] && r[COL.sarf].match(ROOT_RE);
  if (!m) continue;
  const root = normRoot(m[1]);
  if (!root) continue;
  const [s, a] = ayahOf[g].split(':').map(Number);
  const list = (roots[root] ||= []), last = list[list.length - 1];
  if (last && last[0] === s && last[1] === a) last[3]++;
  else list.push([s, a, page[g], 1]);
}
files.set('roots.json', json({
  format: 1, ...ATTR,
  note: 'الجذر (من «مادة» في تصريف المركز، بلا تشكيل) ← آياته: [السورة، الآية، الصفحة، عدد كلماته منه في الآية].',
  roots,
}));

if (CHECK) {
  const stale = [...files].filter(([f, d]) => {
    const fp = path.join(OUT, f);
    return !fs.existsSync(fp) || fs.readFileSync(fp, 'utf8') !== d;
  }).map(([f]) => f);
  if (stale.length) fail(`ملفات غير محدّثة (${stale.length}): ${stale.slice(0, 5).join(', ')} — شغّل node scripts/build-words.mjs`);
  console.log(`build-words: ${files.size} ملفًا مطابقًا`);
} else {
  fs.mkdirSync(path.join(OUT, 'pages'), { recursive: true });
  for (const [f, d] of files) fs.writeFileSync(path.join(OUT, f), d);
  console.log(`build-words: ${N} كلمة، ${Object.keys(centerWno).length} رقمًا مخالفًا في المركز، ${Object.keys(qcfPageDiff).length} صفحة QCF مخالفة`);
}
