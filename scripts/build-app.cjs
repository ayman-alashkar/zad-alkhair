"use strict";

// Keep the two offline-critical documents self-contained. Source files are
// separate for editing; emitted HTML retains the original inline execution order.
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { readerRoutes, supported, shareOrigin, preview, indexPath } = require("./quran-routes.cjs");
const { readAppScript } = require("./app-source.cjs");
const esbuild = require("esbuild");
const root = path.resolve(__dirname, "..");
const check = process.argv.includes("--check");
const escape = value => String(value).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
let stale = false;

function write(output, content) {
  const target = path.join(root, output);
  if (fs.existsSync(target) && fs.readFileSync(target, "utf8") === content) return;
  if (check) {
    console.error(`Stale generated file: ${output}; run npm run build`);
    stale = true;
    return;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

function appSources(dir) {
  const css = fs.readFileSync(path.join(dir, "styles.css"), "utf8");
  const js = bundle(dir, readAppScript(dir));
  if (/<\/script[\s>]/i.test(js) || /<\/style[\s>]/i.test(css)) throw Error(`Unsafe inline closing tag in ${dir}`);
  return { css, js };
}

/* esbuild يضمّ إلى الملف الموحّد ما يستورده من وحدات (import)، في دالة مغلقة (iife): لا يبقى منه
   اسم عام على الصفحة. لا تحويل للصياغة ولا تصغير؛ يعيد esbuild تنسيق الشيفرة ويحذف التعليقات،
   فالمصدر الذي يُعدَّل هو src/. */

/* حزمة محرك التسميع (Tilawa v2): تُبنى كملف ESM مستقل وتُحمَّل كسولًا عند الضغط على «تسميع» فقط. */
let tasmeeEngineCache = null;
function buildTasmeeEngine() {
  if (tasmeeEngineCache) return tasmeeEngineCache;
  const entry = path.join(root, "src/reader/tasmee/engine.mjs");
  const result = esbuild.buildSync({
    entryPoints: [entry],
    bundle: true, format: "esm", target: "es2022", charset: "utf8",
    minify: true, legalComments: "none", write: false, logLevel: "silent",
  });
  const code = result.outputFiles[0].text;
  const version = createHash("sha256").update(code).digest("hex").slice(0, 12);
  tasmeeEngineCache = { code, version };
  return tasmeeEngineCache;
}

function bundle(dir, source) {
  const result = esbuild.buildSync({
    stdin: { contents: source, resolveDir: dir, sourcefile: "app.js", loader: "js" },
    bundle: true, format: "iife", target: "esnext", charset: "utf8",
    legalComments: "inline", write: false, logLevel: "silent",
    /* نسخة المصحف (بصمة بياناته وخطوطه) تحل محل __MUSHAF_VERSION__ في src/reader/reader-config.mjs. */
    define: { __MUSHAF_VERSION__: JSON.stringify(mushafVersion()), __TASMEE_ENGINE_VERSION__: JSON.stringify(buildTasmeeEngine().version) },
  });
  return result.outputFiles[0].text;
}

function readerMeta({ mode, surah, path: route }) {
  const listening = mode === "listen";
  const kind = listening ? "استماع" : "قراءة";
  const label = surah ? `سورة ${surah.name} — ${kind}` : listening ? "مشغّل التلاوة في زاد الخير" : "قارئ زاد الخير";
  const title = surah ? `${label} | زاد الخير` : label;
  const description = surah
    ? listening ? `استمع إلى سورة ${surah.name} بصوت القارئ الذي تختاره في مشغّل زاد الخير.`
      : `اقرأ سورة ${surah.name} في المصحف الشريف مع التفسير الوجيز في زاد الخير.`
    : listening ? "استمع إلى القرآن العظيم في مشغّل زاد الخير." : "اقرأ القرآن العظيم في مصحف زاد الخير.";
  const image = surah ? `/social/surah/surah-${String(surah.n).padStart(3, "0")}-${mode}-v2.jpg`
    : `/social/zad-alkhair-${listening ? "listen" : "reader"}-share-v2.jpg`;
  const meta = (name, content) => `<meta ${name.startsWith("og:") ? "property" : "name"}="${name}" content="${escape(content)}">`;
  return [
    `<title>${escape(title)}</title>`,
    meta("description", description),
    meta("robots", preview || listening || !surah ? "noindex,follow" : "index,follow,max-image-preview:large"),
    `<link rel="canonical" href="https://zad-alkhair.net${route}">`,
    meta("og:type", "website"), meta("og:locale", "ar_AR"), meta("og:site_name", "زاد الخير"),
    meta("og:url", shareOrigin + route), meta("og:title", title), meta("og:description", description),
    meta("og:image", shareOrigin + image), meta("og:image:alt", label),
    meta("og:image:width", "1200"), meta("og:image:height", "675"),
    meta("twitter:card", "summary_large_image"), meta("twitter:title", title),
    meta("twitter:description", description), meta("twitter:image", shareOrigin + image),
  ].join("\n");
}

for (const name of ["home", "reader"]) {
  const dir = path.join(root, "src", name);
  let template = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  const { css, js } = appSources(dir);
  const cssMarker = "<!-- @inline styles.css -->", jsMarker = "<!-- @inline app.js -->";
  for (const marker of [cssMarker, jsMarker]) {
    if (template.split(marker).length !== 2) throw Error(`Expected one ${marker} in ${name}`);
  }
  if (name === "home") {
    write("index.html", template.replace(cssMarker, () => css).replace(jsMarker, () => js));
    continue;
  }
  template = template.replace("<!-- @quran-route-config -->", `<meta name="zk-direct-reader" content="${[...supported].join(",")}">`)
    .replace("</body>", `<noscript><p>فعّل JavaScript لفتح المصحف ومشغّل التلاوة. <a href="${indexPath}">فهرس القرآن</a></p></noscript>\n</body>`);
  const readerShell = template.replace(cssMarker, () => css).replace(jsMarker, () => js);

  const version = createHash("sha256").update(css).update("\0").update(js).digest("hex").slice(0, 12);
  const assets = "/quran/runtime/reader";
  write("quran/runtime/reader.css", css);
  write("quran/runtime/reader.js", js);
  write("quran/runtime/tasmee-engine.mjs", buildTasmeeEngine().code);
  const directTemplate = template
    .replace(`<style>${cssMarker}</style>`, `<link rel="stylesheet" href="${assets}.css?v=${version}">`)
    .replace(`<script>${jsMarker}</script>`, `<script src="${assets}.js?v=${version}"></script>`);
  for (const route of readerRoutes) {
    const pageTemplate = route.mode === "read" && !route.surah ? readerShell : directTemplate;
    const html = pageTemplate.replace("<!-- @reader-meta -->", () => readerMeta(route));
    write(`${route.path.slice(1)}index.html`, html);
  }
}

/* بصمة المصحف: صفحات data/qcf-v4 وخطوطه. تتغيّر مع أي ملف، فيأخذ القارئ وعامل الخدمة الملفات الجديدة. */
function mushafVersion() {
  const hash = createHash("sha256");
  for (const rel of ["data/qcf-v4", "fonts/qcf-v4", "fonts/qcf4"]) {
    const dir = path.join(root, rel);
    for (const f of fs.readdirSync(dir, { recursive: true }).filter(f => /\.(json|woff2?)$/.test(f)).sort())
      hash.update(rel + "/" + f).update(fs.readFileSync(path.join(dir, f)));
  }
  return hash.digest("hex").slice(0, 12);
}
const MUSHAF_VERSION_RE = /^const MUSHAF_VERSION=.*;$/m;
const worker = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const directPaths = /^const DIRECT_QURAN_PATHS=.*;$/m;
if (!directPaths.test(worker)) throw Error("Missing direct Quran paths in sw.js");
if (!MUSHAF_VERSION_RE.test(worker)) throw Error("Missing MUSHAF_VERSION in sw.js");
write("sw.js", worker.replace(directPaths, `const DIRECT_QURAN_PATHS=new Set(${JSON.stringify(readerRoutes.map(route => route.path))});`)
  .replace(MUSHAF_VERSION_RE, `const MUSHAF_VERSION=${JSON.stringify(mushafVersion())};`));
if (stale) process.exitCode = 1;
