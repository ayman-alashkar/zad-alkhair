"use strict";
/* يبني ملف JavaScript لمصحف كيندل (kindle/app.js) من src/kindle/.
   متصفح Kindle Scribe نسخة من Chrome 80 لكنها لا تفهم ?. ولا ??، فيحوّل esbuild الشيفرة إلى مستوى Chrome 79.
   --check: يتأكد أن الملفات المنشورة مطابقة للمصادر دون أن يكتبها. */
const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("esbuild");
const root = path.resolve(__dirname, "..");
const check = process.argv.includes("--check");
const ENTRIES = { app: ["quran", "initQuran"] };
let stale = false;
for (const [name, [file, init]] of Object.entries(ENTRIES)) {
  const result = esbuild.buildSync({
    stdin: { contents: `import { ${init} } from "./${file}.mjs";\n${init}();\n`, resolveDir: path.join(root, "src/kindle"), sourcefile: name + ".js", loader: "js" },
    bundle: true, format: "iife", target: "chrome79", charset: "utf8", minify: true,
    legalComments: "none", write: false, logLevel: "silent",
    define: { __MUSHAF_VERSION__: '"kindle"' },
  });
  const out = path.join(root, "kindle", name + ".js");
  const text = result.outputFiles[0].text;
  if (fs.existsSync(out) && fs.readFileSync(out, "utf8") === text) continue;
  if (check) { console.error(`Stale generated file: kindle/${name}.js; run npm run build`); stale = true; continue; }
  fs.writeFileSync(out, text);
  console.log(`Wrote kindle/${name}.js (${Math.round(text.length / 1024)} KB)`);
}
if (stale) process.exit(1);
