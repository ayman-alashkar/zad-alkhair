"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..");
const loadHelpers = () => import(pathToFileURL(path.join(root, "src/reader/tasmee/helpers.mjs")).href);

test("tasmee passage extractor resolves single-surah pages and falls back to free mode on multi-surah pages", async () => {
  const { pagePassageFromAyahs } = await loadHelpers();
  assert.deepEqual(pagePassageFromAyahs(["18:60", "18:61", "18:70"]), { surah: 18, fromAyah: 60, toAyah: 70 });
  assert.equal(pagePassageFromAyahs(["113:5", "114:1"]), null);
  assert.equal(pagePassageFromAyahs([]), null);
});

test("tasmee helpers compare word refs and map error classes to Arabic labels", async () => {
  const { compareWordRef, errorClassLabel, microphoneErrorMessage, wordRefKey } = await loadHelpers();
  assert.equal(wordRefKey({ surah: 2, ayah: 255, word: 3 }), "2:255:3");
  assert.ok(compareWordRef({ surah: 2, ayah: 1, word: 2 }, { surah: 2, ayah: 1, word: 5 }) < 0);
  assert.equal(compareWordRef({ surah: 2, ayah: 2, word: 1 }, { surah: 2, ayah: 2, word: 1 }), 0);
  assert.equal(errorClassLabel("wrong_word"), "كلمة مختلفة");
  assert.equal(errorClassLabel("omitted_word"), "كلمة ساقطة");
  assert.match(microphoneErrorMessage({ reason: "denied" }), /الميكروفون/);
});

test("tasmee policy, context snippet, and duration formatting work cleanly", async () => {
  const { ayahContextSnippet, buildSessionPolicy, formatDurationClock, sessionAccuracyPct } = await loadHelpers();
  const sensitive = buildSessionPolicy({ sensitivity: "sensitive", countSelfCorrections: false });
  assert.deepEqual(sensitive.confirm, { after: "next-word" });
  assert.equal(sensitive.minConfidence, 0.38);

  const strict = buildSessionPolicy({ sensitivity: "strict", countSelfCorrections: true });
  assert.equal(strict.minConfidence, 0.7);
  assert.equal(strict.countSelfCorrections, true);

  assert.equal(sessionAccuracyPct(100, 3), 97);
  assert.equal(formatDurationClock(65000), "01:05");

  const snip = ayahContextSnippet("الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ الرَّحْمَنِ الرَّحِيمِ", 4);
  assert.equal(snip.target, "الْعَالَمِينَ");
  assert.match(snip.before, /لِلَّهِ رَبِّ/);
  assert.match(snip.after, /الرَّحْمَنِ الرَّحِيمِ/);
});

test("tasmee engine is emitted as a separate lazy ESM bundle and never eagerly bundled into reader.js", () => {
  const enginePath = path.join(root, "quran/runtime/tasmee-engine.mjs");
  assert.ok(fs.existsSync(enginePath), "quran/runtime/tasmee-engine.mjs should be built");
  const readerJs = fs.readFileSync(path.join(root, "quran/runtime/reader.js"), "utf8");
  assert.match(readerJs, /\/quran\/runtime\/tasmee-engine\.mjs\?v=/);
  assert.doesNotMatch(readerJs, /onnxruntime-web/);
});

test("security headers allow microphone only for same-origin tasmee", () => {
  const headers = fs.readFileSync(path.join(root, "_headers"), "utf8");
  assert.match(headers, /Permissions-Policy:[^\n]*microphone=\(self\)/);
});
