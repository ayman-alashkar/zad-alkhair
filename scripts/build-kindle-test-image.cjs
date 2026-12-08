"use strict";
/* صورة صفحة المصحف التجريبية لصفحة فحص كيندل (kindle/test/).
   ترسم صفحة واحدة بخط QCF V4 بقياس شاشة Kindle Scribe (1860×2480، 300ppi)
   ثم تحوّلها إلى ١٦ درجة رمادي، وهي درجات شاشة الحبر الإلكتروني.
   يحتاج Google Chrome وPython مع Pillow. ليس جزءًا من npm run build.
   الاستعمال: node scripts/build-kindle-test-image.cjs [رقم الصفحة، افتراضيًا 3] */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const page = Number(process.argv[2] || 3);
const id = String(page).padStart(3, "0");
const data = JSON.parse(fs.readFileSync(path.join(root, "data/qcf-v4/pages", id + ".json"), "utf8"));
const fontFile = path.join(root, "fonts/qcf-v4", "p" + page + ".woff2");
const WIDTH = 1860, HEIGHT = 2480;

const lines = data.lines.map(line =>
  '<div class="line">' + line.words.map(word => "<span>" + word.char + "</span>").join("") + "</div>"
).join("\n");

const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
@font-face{font-family:"QCF";src:url("file://${fontFile}") format("woff2")}
html,body{margin:0;background:#fff}
.page{box-sizing:border-box;width:${WIDTH}px;height:${HEIGHT}px;padding:110px 120px;
  display:flex;flex-direction:column;justify-content:space-between}
.line{display:flex;justify-content:space-between;font-family:"QCF";font-size:98px;line-height:1;color:#000}
</style></head><body><div class="page">${lines}</div></body></html>`;

const work = fs.mkdtempSync(path.join(os.tmpdir(), "kindle-test-"));
const htmlFile = path.join(work, "page.html");
const shot = path.join(work, "shot.png");
fs.writeFileSync(htmlFile, html);

const chrome = process.env.CHROME_PATH || "google-chrome";
const run = spawnSync(chrome, [
  "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
  "--force-device-scale-factor=1", "--allow-file-access-from-files",
  "--virtual-time-budget=4000", `--window-size=${WIDTH},${HEIGHT}`,
  "--screenshot=" + shot, "file://" + htmlFile
], { encoding: "utf8" });
if (!fs.existsSync(shot)) throw Error("Chrome did not write the screenshot:\n" + run.stderr);

const out = path.join(root, "kindle/test", "page-" + id + ".png");
fs.mkdirSync(path.dirname(out), { recursive: true });
const py = spawnSync("python3", ["-c",
  "import sys;from PIL import Image;" +
  "im=Image.open(sys.argv[1]).convert('L');" +
  "im=im.point(lambda v:round(v/17)*17);" +
  "im.quantize(16).convert('L').save(sys.argv[2],optimize=True)",
  shot, out], { encoding: "utf8" });
if (py.status !== 0) throw Error(py.stderr);
console.log("Wrote " + path.relative(root, out) + " (" + Math.round(fs.statSync(out).size / 1024) + " KB)");
