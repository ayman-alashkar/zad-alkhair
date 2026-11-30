/* الملف الموحّد لكل تطبيق دالة مغلقة (esbuild iife): لا يبقى من وحداته اسم عام على الصفحة. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = rel => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");

test("the home and reader bundles leave no global names on the page", () => {
  assert.match(read("scripts/build-app.cjs"), /format: "iife"/);
  assert.match(read("quran/runtime/reader.js"), /^\(\(\) => \{/);
  assert.match(read("index.html"), /<script>\(\(\) => \{\n {2}\/\/ src\/home\//);
});
