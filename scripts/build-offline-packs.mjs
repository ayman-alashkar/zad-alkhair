#!/usr/bin/env node
/* يبني data/offline-packs.json: حزم «التنزيل للقراءة دون اتصال» التي يختارها المستخدم في القارئ.
   لا ينزل شيء إلا بموافقته؛ وهذه القائمة تخبر عامل الخدمة بملفات كل حزمة، وتخبر الصفحة بحجمها.

   - الأساس: المصحف (صفحات QCF وخطوطها)، والمختصر والوجيز، ونص المصحف العثماني، ونوافذ الكلمة
     (المعنى والتصريف والإعراب)، وإعراب الآيات، والمتشابهات، والجذور، وبيانات القراءات (بطاقتها)،
     والفوائد وأسباب النزول والمقاصد وعدّ الآي وترقيم التلاوات.
   - اختياري: مصحف القراءات المرسوم، والسعدي، والبغوي، والقرطبي.

   لكل ملف [الرابط، بصمته، حجمه في التنزيل]. الحجم تقدير لما يُنقل فعلًا: JSON مضغوطًا (كما يرسله
   الخادم)، والخطوط بحجمها. البصمة ليُعاد تنزيل ما تغيّر وحده بعد تحديث البيانات.
   يُشغَّل بعد build-app.cjs لأن روابط المصحف تحمل بصمته (MUSHAF_VERSION) من sw.js.
   الاستعمال: node scripts/build-offline-packs.mjs [--check] */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data/offline-packs.json");
const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const MUSHAF_VERSION = (sw.match(/^const MUSHAF_VERSION="([^"]+)";$/m) || [])[1];
if (!MUSHAF_VERSION) throw new Error("MUSHAF_VERSION غير موجود في sw.js");
const pad = n => String(n).padStart(3, "0");

const listDir = (dir, re = /\.json$/) => fs.readdirSync(path.join(ROOT, dir)).filter(f => re.test(f)).sort().map(f => `${dir}/${f}`);
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1));

function entry(rel, query = "") {
  const buf = fs.readFileSync(path.join(ROOT, rel));
  const hash = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 12);
  const bytes = /\.(woff2?|ttf|gz)$/.test(rel) ? buf.length : zlib.gzipSync(buf, { level: 6 }).length;
  // على الجهاز: عامل الخدمة يحفظ ملفات JSON مضغوطة (sw.js packedResponse)، وغيرها كما نزل
  const disk = /\.json$/.test(rel) ? bytes : buf.length;
  return ["/" + rel + query, hash, bytes, disk];
}

const Q = "?v=" + MUSHAF_VERSION;
const mushaf = [
  ...["index.json", "verses.json", ...range(604, p => `pages/${pad(p)}.json`)].map(f => entry("data/qcf-v4/" + f, Q)),
  ...range(604, p => entry(`fonts/qcf-v4/p${p}.${p === 328 ? "woff" : "woff2"}`, Q)),
  entry("fonts/qcf4/QCF4_QBSML.woff2"), entry("fonts/qcf4/QCF4_Hafs_01_W.woff2"),
  entry("fonts/qul/QCF_SurahHeader_COLOR-Regular.ttf"),
];
const files = list => list.map(f => entry(f));

const PACKS = [
  {
    id: "base", title: "الأساس", optional: false,
    items: ["المصحف", "التفسير المختصر والوجيز", "معاني الكلمات وتصريفها وإعرابها", "إعراب الآيات", "القراءات (بطاقة الكلمة)", "غريب القرآن (السراج)", "المتشابهات والجذور", "فوائد الصفحات وأسباب النزول ومقاصد السور"],
    files: [
      ...mushaf,
      ...files(listDir("data/quran-uthmani")),
      ...files(listDir("data/tafsir/al-wajeez")),
      ...files(listDir("data/tafsir/al-mukhtasar")),
      ...files(["data/words/index.json", "data/words/mutashabihat.json", "data/words/roots.json", ...listDir("data/words/pages")]),
      ...files(listDir("data/gharib/pages")),
      ...files(listDir("data/i3rab/markaz-tafsir")),
      ...files(["data/qiraat/index.json", "data/qiraat/statements.json", ...listDir("data/qiraat/pages")]),
      ...files(["data/qiraat-src/ayah-count.json", "data/riwaya-audio.json", "data/fawaed.json", "data/nuzool.json", "data/surah-goals.json"]),
    ],
  },
  {
    id: "qiraat", title: "القراءات العشر", optional: true,
    items: ["مصحف الروايات العشرين على صفحات المدينة"],
    files: files(["data/qiraat-mushaf/meta.json", ...listDir("data/qiraat-mushaf/pages")]),
  },
  { id: "saadi", title: "تفسير السعدي", optional: true, items: ["تيسير الكريم الرحمن"], files: files(listDir("data/tafsir/al-saadi")) },
  { id: "baghawi", title: "تفسير البغوي", optional: true, items: ["معالم التنزيل"], files: files(listDir("data/tafsir/al-baghawi")) },
  { id: "qurtubi", title: "تفسير القرطبي", optional: true, items: ["الجامع لأحكام القرآن"], files: files(listDir("data/tafsir/al-qurtubi")) },
];

for (const p of PACKS) {
  p.bytes = p.files.reduce((n, f) => n + f[2], 0);
  p.disk = p.files.reduce((n, f) => n + f[3], 0);   // ما يشغله على الجهاز
  p.files = p.files.map(f => f.slice(0, 3));
  p.version = crypto.createHash("sha256").update(p.files.map(f => f[0] + f[1]).join("\n")).digest("hex").slice(0, 12);
}
const text = JSON.stringify({ format: 1, about: "حزم التنزيل للقراءة دون اتصال؛ لكل ملف [الرابط، البصمة، حجم التنزيل]. يبنيها scripts/build-offline-packs.mjs", packs: PACKS }) + "\n";
if (process.argv.includes("--check")) {
  if (!fs.existsSync(OUT) || fs.readFileSync(OUT, "utf8") !== text) { console.error("data/offline-packs.json قديم؛ شغّل node scripts/build-offline-packs.mjs"); process.exit(1); }
} else fs.writeFileSync(OUT, text);
console.log("offline-packs: " + PACKS.map(p => `${p.id} ${(p.bytes / 1048576).toFixed(1)}MB/${p.files.length}`).join("، "));
