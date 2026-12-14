// يجلب «السراج في بيان غريب القرآن» (محمد بن عبد العزيز الخضيري) من الموسوعة القرآنية، آية آية،
// ويحفظه كما هو في data/gharib-src/siraj.json.gz. يُشغَّل مرة واحدة (أو عند تحديث المصدر)، ثم يبني منه
// scripts/build-gharib.mjs ملفات القارئ. الإذن باستعمال الكتاب موجود (أيمن، ديسمبر ٢٠٢٦).
//   node scripts/fetch-siraj.mjs
// طلبان في وقت واحد. عند تجاوز حد الطلبات (429) ينتظر ما يطلبه الخادم ثم يعيد. وما جُلب يُحفظ أولًا
// بأول في ملف مؤقت، فإن توقف البرنامج أكمل من حيث توقف.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data/gharib-src/siraj.json.gz');
const BOOK = 491;
const API = 'https://api.quranpedia.net/v1/ayah';
const H = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/mushaf-src/hafs.json'), 'utf8'));

const ayahs = [];
for (const s of H.surahs) for (let a = 1; a <= s.ayah_count; a++) ayahs.push([s.number, a]);

const CACHE = path.join(os.tmpdir(), 'zad-siraj-cache.json');
const out = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : {};
const sleep = ms => new Promise(res => setTimeout(res, ms));

async function get(s, a) {
  for (let tries = 0; ; tries++) {
    const r = await fetch(`${API}/${s}/${a}/meanings`).catch(e => ({ ok: false, status: e.message, headers: new Map() }));
    if (r.ok) {
      const books = await r.json();
      const b = (Array.isArray(books) ? books : []).find(x => x?.book_info?.id === BOOK);
      return b ? b.words.map(w => [w.text, w.meaning]) : [];
    }
    if (tries >= 8) throw new Error(`${s}:${a} HTTP ${r.status}`);
    const wait = Number(r.headers.get?.('retry-after')) || 0;
    await sleep(Math.max(wait * 1000, 2000 * (tries + 1)));
  }
}

const todo = ayahs.filter(([s, a]) => !(`${s}:${a}` in out));
let next = 0, done = 0;
async function worker() {
  while (next < todo.length) {
    const [s, a] = todo[next++];
    out[`${s}:${a}`] = await get(s, a);
    if (++done % 250 === 0) { fs.writeFileSync(CACHE, JSON.stringify(out)); console.log(`${ayahs.length - todo.length + done}/${ayahs.length}`); }
    await sleep(120);
  }
}
await Promise.all([worker(), worker()]);
fs.writeFileSync(CACHE, JSON.stringify(out));

const sorted = {};
for (const [s, a] of ayahs) if (out[`${s}:${a}`]?.length) sorted[`${s}:${a}`] = out[`${s}:${a}`];
const doc = {
  source: 'السراج في بيان غريب القرآن — محمد بن عبد العزيز الخضيري، مكتبة الملك فهد الوطنية، الطبعة الأولى ١٤٢٩هـ',
  via: `الموسوعة القرآنية quranpedia.net (الكتاب ${BOOK})`,
  fetched: new Date().toISOString().slice(0, 10),
  ayahs: sorted,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, zlib.gzipSync(JSON.stringify(doc), { level: 9 }));
const n = Object.values(sorted).reduce((t, w) => t + w.length, 0);
console.log(`siraj: ${Object.keys(sorted).length} آية فيها غريب، ${n} عبارة → ${path.relative(ROOT, OUT)}`);
