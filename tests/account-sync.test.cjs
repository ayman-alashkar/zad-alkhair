"use strict";
/* قواعد الدمج في مزامنة الحساب (src/shared/account-sync.mjs)، دون متصفح ولا خادم. */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const load = () => import(path.join(__dirname, "../src/shared/account-sync.mjs"));
const group = async key => (await load()).GROUPS.find(g => g.key === key);
const NOW = 1_800_000_000_000;

test("a new device's own preferences lose to the account's on the first sync", async () => {
  const { localChanges, mergeMaps } = await load();
  const g = await group("prefs.reader");
  const remote = { "zad:qcf4:theme": { v: "dark", t: NOW - 86400000 } };
  const changes = localChanges(g, { "zad:qcf4:theme": "light", "zad:riwaya": "warsh" }, {}, true, NOW);
  const merged = mergeMaps(g, remote, changes, NOW);
  assert.equal(merged["zad:qcf4:theme"].v, "dark", "the account's theme stays");
  assert.equal(merged["zad:riwaya"].v, "warsh", "what the account lacks is taken from the device");
});

test("after the first sync a change on the device wins", async () => {
  const { localChanges, mergeMaps } = await load();
  const g = await group("prefs.reader");
  const base = { "zad:qcf4:theme": { v: "dark", t: NOW - 1000 } };
  const changes = localChanges(g, { "zad:qcf4:theme": "light" }, base, false, NOW);
  assert.equal(mergeMaps(g, base, changes, NOW)["zad:qcf4:theme"].v, "light");
});

test("a bookmark removed on one device is removed everywhere and does not come back", async () => {
  const { localChanges, mergeMaps } = await load();
  const g = await group("bookmarks.pages");
  const base = { hifz: { v: { page: 50, savedAt: NOW - 5000 }, t: NOW - 5000 } };
  const removed = localChanges(g, {}, base, false, NOW);
  assert.deepEqual(removed.hifz, { v: null, t: NOW });
  const merged = mergeMaps(g, base, removed, NOW);
  assert.equal(merged.hifz.v, null);
  // the other device still has the old bookmark in its base and unchanged locally: no change, so the removal stands
  const other = localChanges(g, { hifz: { page: 50, savedAt: NOW - 5000 } }, base, false, NOW + 10);
  assert.deepEqual(mergeMaps(g, merged, other, NOW + 10).hifz.v, null);
  // a bookmark placed after the removal wins over it
  const later = localChanges(g, { hifz: { page: 60, savedAt: NOW + 20 } }, merged, false, NOW + 20);
  assert.equal(mergeMaps(g, merged, later, NOW + 20).hifz.v.page, 60);
});

test("hafiz highlights merge word by word, the newer edit of each word winning", async () => {
  const { localChanges, mergeMaps } = await load();
  const g = await group("hafiz.words");
  const remote = { 10: { v: { c: 1, t: NOW - 100 }, t: NOW - 100 }, 11: { v: { c: 2, t: NOW - 50 }, t: NOW - 50 } };
  const local = { 10: { c: 3, t: NOW - 10 }, 11: { c: 4, t: NOW - 500 }, 12: { n: "مراجعة", t: NOW - 1 } };
  const merged = mergeMaps(g, remote, localChanges(g, local, {}, true, NOW), NOW);
  assert.equal(merged[10].v.c, 3, "the device's newer edit");
  assert.equal(merged[11].v.c, 2, "the account's newer edit");
  assert.equal(merged[12].v.n, "مراجعة");
});

test("juz progress keeps the furthest page from either device", async () => {
  const { localChanges, mergeMaps } = await load();
  const g = await group("reading.juz-progress");
  const remote = { "ABCD:3": { v: 48, t: NOW } };
  const merged = mergeMaps(g, remote, localChanges(g, { "ABCD:3": 45, "ABCD:4": 62 }, {}, false, NOW + 1), NOW + 1);
  assert.equal(merged["ABCD:3"].v, 48);
  assert.equal(merged["ABCD:4"].v, 62);
});

test("old removals are forgotten after four months", async () => {
  const { mergeMaps } = await load();
  const g = await group("listen.favorites");
  const merged = mergeMaps(g, { 18: { v: null, t: NOW - 130 * 86400000 }, 36: { v: 1, t: NOW - 130 * 86400000 } }, {}, NOW);
  assert.deepEqual(Object.keys(merged), ["36"]);
});

test("recent visits merge from both devices without removals, newest five shown", async () => {
  const { localChanges, mergeMaps } = await load();
  const g = await group("reading.recent");
  const base = { 10: { v: { savedAt: NOW - 900 }, t: NOW - 900 } };
  const remote = { ...base, 20: { v: { savedAt: NOW - 100 }, t: NOW - 100 } };
  // page 10 fell out of this device's list: not a removal
  const changes = localChanges(g, { 30: { savedAt: NOW - 50 } }, base, false, NOW);
  assert.deepEqual(Object.keys(changes), ["30"]);
  const merged = mergeMaps(g, remote, changes, NOW);
  assert.deepEqual(Object.keys(merged).sort(), ["10", "20", "30"]);
  const many = {};
  for (let p = 1; p <= 14; p++) many[p] = { v: { savedAt: NOW - p }, t: NOW - p };
  assert.equal(Object.keys(mergeMaps(g, many, {}, NOW)).length, 10, "the account keeps the newest ten");
});

test("syncing favourites keeps the order the user dragged them into", async () => {
  const store = new Map([["zad:listen:favorites-v1", "[36,18,67]"]]);
  global.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  global.window = { dispatchEvent() {} };
  global.StorageEvent = class {};
  try {
    const g = await group("listen.favorites");
    g.apply({ 18: 1, 36: 1, 67: 1, 2: 1 });
    assert.equal(store.get("zad:listen:favorites-v1"), "[36,18,67,2]", "new ones go last, the rest keep their order");
    g.apply({ 18: 1, 2: 1 });
    assert.equal(store.get("zad:listen:favorites-v1"), "[18,2]");
  } finally { delete global.localStorage; delete global.window; delete global.StorageEvent; }
});
