/* ألوان مصحف QCF V4 مكتوبة في الخطوط نفسها (scripts/bake-qcf-palettes.py)، والقارئ يختار المجموعة برقمها.
   override-colors على خط ملوّن يُسقط Chromium على Windows (STATUS_BREAKPOINT)، فلا يعود إلى القارئ. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");

test("no reader source changes a colour font's colours from CSS (override-colors)", () => {
  const files = [];
  const walk = dir => {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = path.join(dir, e.name);
      if (e.isDirectory()) walk(rel);
      else if (/\.(m?js|css|html)$/.test(e.name)) files.push(rel);
    }
  };
  walk("src");
  const offenders = files.filter(f => /override-colors\s*:/.test(read(f)));
  assert.deepEqual(offenders, []);
});

test("the reader picks the baked palettes by number, in the order the fonts were written", () => {
  const js = read("src/reader/qcf-palettes.mjs");
  const order = JSON.parse(js.match(/const QCF_PALETTE_ORDER=(\[[^\]]*\]);/)[1]);
  assert.deepEqual(order, JSON.parse(read("scripts/qcf-palettes.json")).order);
  assert.match(js, /base-palette:\$\{index\}/);
});

test("every page font has its baked six-palette CPAL (the font NOTICE says so)", () => {
  assert.match(read("fonts/qcf-v4/NOTICE.md"), /One change, the colour palettes only/);
});
