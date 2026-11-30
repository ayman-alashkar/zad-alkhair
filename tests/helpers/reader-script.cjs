/* يقرأ قسمًا من القارئ ليُشغَّل في vm: الوحدة (.mjs) بعد حذف import وexport، ثم استدعاء دالة تهيئتها
   (initX) إن كانت لها، كما يفعل app.js؛ أو القسم القديم (.js) كما هو. */
const fs = require("node:fs");
const path = require("node:path");

function readerScript(name) {
  const base = path.join(__dirname, "../../src/reader/" + name);
  if (!fs.existsSync(base + ".mjs")) return fs.readFileSync(base + ".js", "utf8");
  const src = fs.readFileSync(base + ".mjs", "utf8").replace(/^import [^\n]*;\n/gm, "").replace(/^export /gm, "");
  const init = "init" + name.split("-").map(w => w[0].toUpperCase() + w.slice(1)).join("");
  return src + `\n;if(typeof ${init}==="function")${init}();\n`;
}

module.exports = { readerScript };
