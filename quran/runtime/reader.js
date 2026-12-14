(() => {
  // src/shared/usage.mjs
  var ZU_ENDPOINT = "https://webqpbcijjbawatykoxe.supabase.co/rest/v1/rpc/record_usage";
  var ZU_KEY = "sb_publishable_51JPJ2XgwWW5l66bwqHN3Q_CJrEtyZv";
  var ZU_STORE = "zad:usage-v1";
  var ZU_OFF = "zad:usage-off";
  var ZU_ID_KEY = "zad:pwa-install-id";
  var ZU_LOCK = "zad:usage-flush-at";
  var ZU_SURFACES = ["home", "prayer", "khatmahs", "adhkar", "quran", "reader", "listen"];
  var ZU_KEYS = ZU_SURFACES.concat("listen_seconds", "tayassar_seconds", "storage_reset", "pack_fresh");
  var ZU_FEATURE = /^(riwaya_listen\.[a-z]{1,16}|riwaya\.[a-z]{1,16}|card\.[a-z0-9-]{1,24}|tafsir\.[a-z0-9-]{1,24}|tajweed|hafiz\.(highlight|note))$/;
  var zuKnown = (key) => ZU_KEYS.includes(key) || ZU_FEATURE.test(key);
  var ZU_KEEP_DAYS = 6;
  var ZU_REOPEN_MS = 30 * 60 * 1e3;
  (function zuReadSwitch() {
    try {
      const q = new URLSearchParams(location.search);
      if (q.has("nostats")) {
        localStorage.setItem(ZU_OFF, "1");
        localStorage.removeItem(ZU_STORE);
      } else if (q.has("stats")) localStorage.removeItem(ZU_OFF);
    } catch (_) {
    }
  })();
  var ZU_BOT = (() => {
    try {
      return navigator.webdriver === true || /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|inspectiontool/i.test(navigator.userAgent || "");
    } catch (_) {
      return false;
    }
  })();
  var ZU_HOST = (() => {
    try {
      return /^((www\.)?zad-alkhair\.net|localhost|127\.0\.0\.1)$/.test(location.hostname);
    } catch (_) {
      return false;
    }
  })();
  function zuOff() {
    if (ZU_BOT || !ZU_HOST) return true;
    try {
      return localStorage.getItem(ZU_OFF) === "1";
    } catch (_) {
      return true;
    }
  }
  function zuDay(t = Date.now()) {
    return new Date(t + 3 * 3600 * 1e3).toISOString().slice(0, 10);
  }
  function zuDeviceId() {
    try {
      let id = localStorage.getItem(ZU_ID_KEY);
      const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (id && valid.test(id)) return id;
      if (crypto.randomUUID) id = crypto.randomUUID();
      else {
        const b = new Uint8Array(16);
        crypto.getRandomValues(b);
        b[6] = b[6] & 15 | 64;
        b[8] = b[8] & 63 | 128;
        const h = [...b].map((v) => v.toString(16).padStart(2, "0")).join("");
        id = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
      }
      localStorage.setItem(ZU_ID_KEY, id);
      return id;
    } catch (_) {
      return null;
    }
  }
  function zuPlatform() {
    const ua = navigator.userAgent || "";
    const uaPlatform = navigator.userAgentData && navigator.userAgentData.platform || "";
    if (/Android/i.test(ua) || /Android/i.test(uaPlatform)) return "android";
    if (/iPad|iPhone|iPod/i.test(ua) || /iPad|iPhone|iPod|iOS/i.test(uaPlatform) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) return "ios";
    if (/Windows|Macintosh|MacIntel|Linux|CrOS/i.test(`${ua} ${uaPlatform} ${navigator.platform || ""}`)) return "desktop";
    return "other";
  }
  function zuTimeZone() {
    try {
      return String(Intl.DateTimeFormat().resolvedOptions().timeZone || "").slice(0, 64) || null;
    } catch (_) {
      return null;
    }
  }
  function zuInstalled() {
    try {
      return window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    } catch (_) {
      return false;
    }
  }
  async function zuPersisted() {
    try {
      return navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null;
    } catch (_) {
      return null;
    }
  }
  function zuRead() {
    try {
      const v = JSON.parse(localStorage.getItem(ZU_STORE) || "{}");
      return v && typeof v === "object" && !Array.isArray(v) ? v : {};
    } catch (_) {
      return {};
    }
  }
  function zuWrite(store) {
    try {
      localStorage.setItem(ZU_STORE, JSON.stringify(store));
    } catch (_) {
    }
  }
  function zuAdd(counts) {
    if (zuOff()) return;
    const store = zuRead(), day = zuDay(), oldest = zuDay(Date.now() - ZU_KEEP_DAYS * 864e5);
    for (const d of Object.keys(store)) if (d < oldest) delete store[d];
    const row = store[day] || (store[day] = {});
    for (const [key, n] of Object.entries(counts)) {
      if (!zuKnown(key) || !(n > 0)) continue;
      row[key] = (row[key] || 0) + Math.round(n);
    }
    if (!Object.keys(row).length) delete store[day];
    zuWrite(store);
  }
  function zuSubtract(day, sent) {
    const store = zuRead(), row = store[day];
    if (!row) return;
    for (const [key, n] of Object.entries(sent)) {
      row[key] = (row[key] || 0) - n;
      if (row[key] <= 0) delete row[key];
    }
    if (!Object.keys(row).length) delete store[day];
    zuWrite(store);
  }
  function zuFeature(key, n = 1) {
    zuAdd({ [key]: n });
  }
  var zuShown = null;
  var zuWanted = null;
  var zuSurfaceTimer = 0;
  var zuHiddenAt = 0;
  var zuSurfaceListeners = [];
  function zuOnSurface(fn) {
    zuSurfaceListeners.push(fn);
  }
  var zuCurrentSurface = () => zuShown;
  function zuSurface(name) {
    if (!ZU_SURFACES.includes(name)) return;
    zuWanted = name;
    clearTimeout(zuSurfaceTimer);
    zuSurfaceTimer = setTimeout(() => {
      if (document.hidden || zuWanted === zuShown) return;
      zuShown = zuWanted;
      zuAdd({ [zuShown]: 1 });
      for (const fn of zuSurfaceListeners) {
        try {
          fn(zuShown);
        } catch (_) {
        }
      }
    }, 600);
  }
  var zuAudioFrom = 0;
  var zuAudioCarry = 0;
  var zuAudioTayassar = () => false;
  var zuAudioFeature = () => null;
  function zuCommitAudio(keepGoing) {
    if (!zuAudioFrom) return;
    const now = Date.now(), ms = now - zuAudioFrom;
    zuAudioFrom = keepGoing ? now : 0;
    if (ms <= 0 || ms > 3600 * 1e3) return;
    const total = ms + zuAudioCarry, secs = Math.floor(total / 1e3);
    zuAudioCarry = total - secs * 1e3;
    if (!secs) return;
    let tayassar = false, feature = null;
    try {
      tayassar = !!zuAudioTayassar();
    } catch (_) {
    }
    try {
      feature = zuAudioFeature();
    } catch (_) {
    }
    const add = { listen_seconds: secs };
    if (tayassar) add.tayassar_seconds = secs;
    if (feature) add[feature] = secs;
    zuAdd(add);
  }
  function zuTrackAudio(el3, isTayassar, featureOf) {
    if (!el3) return;
    if (typeof isTayassar === "function") zuAudioTayassar = isTayassar;
    if (typeof featureOf === "function") zuAudioFeature = featureOf;
    el3.addEventListener("playing", () => {
      if (!zuAudioFrom) zuAudioFrom = Date.now();
    });
    for (const type of ["pause", "ended", "waiting", "emptied", "error"]) el3.addEventListener(type, () => zuCommitAudio(false));
    setInterval(() => zuCommitAudio(true), 3e4);
  }
  var zuFlushing = false;
  async function zuFlush() {
    zuCommitAudio(true);
    if (zuFlushing || zuOff() || navigator.onLine === false) return;
    const store = zuRead(), days = Object.keys(store).sort();
    if (!days.length) return;
    try {
      if (Date.now() - (Number(localStorage.getItem(ZU_LOCK)) || 0) < 15e3) return;
      localStorage.setItem(ZU_LOCK, String(Date.now()));
    } catch (_) {
      return;
    }
    const id = zuDeviceId();
    if (!id) return;
    zuFlushing = true;
    const persisted = await zuPersisted();
    try {
      for (const day of days) {
        const counts = store[day], base = {}, features = {};
        for (const [key, n] of Object.entries(counts)) (ZU_KEYS.includes(key) ? base : features)[key] = n;
        const body = { p_device: id, p_day: day, p_platform: zuPlatform(), p_installed: zuInstalled(), p_tz: zuTimeZone(), p_persisted: persisted, p_counts: base };
        if (Object.keys(features).length) body.p_features = features;
        const r = await fetch(ZU_ENDPOINT, {
          method: "POST",
          keepalive: true,
          headers: { "Content-Type": "application/json", apikey: ZU_KEY, Authorization: "Bearer " + ZU_KEY },
          body: JSON.stringify(body)
        });
        if (r.ok || r.status >= 400 && r.status < 500) zuSubtract(day, counts);
        else break;
      }
    } catch (_) {
    } finally {
      zuFlushing = false;
      try {
        localStorage.removeItem(ZU_LOCK);
      } catch (_) {
      }
    }
  }
  (function zuCheckStorageReset() {
    try {
      if (zuOff() || zuPlatform() !== "android" || !zuInstalled()) return;
      if (localStorage.getItem(ZU_ID_KEY)) return;
      zuDeviceId();
      zuAdd({ storage_reset: 1 });
    } catch (_) {
    }
  })();
  function zuPackFresh() {
    zuAdd({ pack_fresh: 1 });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      zuHiddenAt = Date.now();
      zuFlush();
      return;
    }
    if (zuHiddenAt && Date.now() - zuHiddenAt > ZU_REOPEN_MS) zuShown = null;
    zuHiddenAt = 0;
    if (zuWanted) zuSurface(zuWanted);
  });
  window.addEventListener("pagehide", () => zuFlush());
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      zuShown = null;
      if (zuWanted) zuSurface(zuWanted);
    }
  });
  window.addEventListener("online", () => zuFlush());
  setTimeout(() => zuFlush(), 4e3);
  setInterval(() => zuFlush(), 15 * 60 * 1e3);

  // src/reader/util.mjs
  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  }
  function pad3(n) {
    return String(Number(n) || 0).padStart(3, "0");
  }
  function ar(n) {
    return String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]);
  }

  // src/reader/reader-state.mjs
  var reading = {
    /* الصفحات المرسومة في المسار: رقم الصفحة ← عنصرها */
    pages: /* @__PURE__ */ new Map(),
    currentPage: 1,
    /* الآية المحددة (سورة:آية) والكلمة التي حُددت منها، لقائمة الآية */
    selectedKey: null,
    selectedAnchor: null,
    toolsTimer: null,
    /* مؤقت إخفاء أدوات القراءة */
    /* بيانات مصحف QCF: الفهرس، وخريطة السور، وفهرس الآيات */
    qcfMeta: null,
    chapterMap: /* @__PURE__ */ new Map(),
    verseIndex: null,
    navigationBusy: false,
    /* انتقال بين الصفحات جارٍ */
    readerReturnToListen: false,
    /* فُتح المصحف من صفحة الاستماع، فالرجوع يعيد إليها */
    readerReturnToQuranHome: false,
    /* فُتح المصحف من فهرس القرآن، فالرجوع يعيد إليه */
    /* الإقلاع: يكتمل حين تُحمَّل خطوط المصحف وتُرسم الصفحة الحالية (readerBootReady يضعه state.js) */
    readerBooted: false,
    readerGoPending: false,
    /* انتقال طُلب قبل اكتمال الإقلاع */
    readerBootDone: () => {
    },
    readerBootReady: null,
    surahHeaderReady: false
    /* خط رؤوس السور الملوّن جاهز */
  };

  // src/reader/page-engine.mjs
  var engines = /* @__PURE__ */ new Map();
  var activeId = "qcf";
  var engineListeners = [];
  var headerDecorators = [];
  function registerEngine(engine) {
    engines.set(engine.id, engine);
  }
  function activeEngine() {
    return engines.get(activeId) || engines.get("qcf");
  }
  function activeEngineId() {
    return activeId;
  }
  async function setActiveEngine(id) {
    if (!engines.has(id) || id === activeId) return;
    activeId = id;
    for (const listener of engineListeners) await listener(id);
  }
  function onEngineChange(listener) {
    engineListeners.push(listener);
  }
  function selectEngineAtBoot(id) {
    if (engines.has(id)) activeId = id;
  }
  async function refreshEngine() {
    for (const listener of engineListeners) await listener(activeId);
  }
  function onPageHeader(decorator) {
    headerDecorators.push(decorator);
  }
  function decoratePageHeader(metaEl, page) {
    if (!metaEl) return;
    for (const decorate of headerDecorators) decorate(metaEl, page);
  }

  // src/reader/engines/qcf.mjs
  var normalize = (s) => (s || "").replace(/[\u064B-\u065F\u0670\u06D6-\u06EDـ]/g, "");
  function isAllah(t) {
    const n = normalize(t);
    return n.includes("الله") || n.includes("لله");
  }
  function groupLineWords(words) {
    const groups = [];
    let g2 = null;
    for (const w of words) {
      const key = w.verse_key || null;
      if (key && g2 && g2.key === key) {
        g2.words.push(w);
      } else {
        g2 = { key, words: [w] };
        groups.push(g2);
      }
    }
    return groups;
  }
  function makeWord(w, key, gi) {
    const s = document.createElement("span");
    if (key) s.dataset.ayah = key;
    if (Number.isInteger(gi)) s.dataset.gi = String(gi);
    s.className = "word" + (w.type === "end" ? " end" : "") + (isAllah(w.text) ? " allah" : "");
    s.textContent = w.char;
    s.dataset.text = w.text || "";
    return s;
  }
  function makeVerseSegment(group, env2, page, lineNo) {
    const seg = document.createElement("span");
    seg.className = "verse-segment";
    if (group.key) seg.dataset.ayah = group.key;
    for (const w of group.words) seg.appendChild(makeWord(w, group.key, env2.wordGi?.(page, lineNo, w)));
    return seg;
  }
  function surahIdForHeader(data, lineIndex) {
    for (let i = lineIndex + 1; i < (data.lines || []).length; i++) {
      for (const w of data.lines[i].words || []) {
        if (w.verse_key) {
          const n = Number(String(w.verse_key).split(":")[0]);
          if (n) return n;
        }
      }
    }
    const fallback = Number(data.lines?.[lineIndex]?.words?.[0]?.sura || data.lines?.[lineIndex]?.words?.[0]?.surah || 0);
    return fallback || Number(data.surahs?.[0]?.id || 0);
  }
  function qcfRenderLines(host, data, env2) {
    for (let lineIndex = 0; lineIndex < data.lines.length; lineIndex++) {
      const line = data.lines[lineIndex];
      const lineEl = document.createElement("div");
      lineEl.className = "line";
      const inner = document.createElement("div");
      inner.className = "line-inner";
      const first = line.words[0];
      inner.style.fontFamily = `"${data.font || "QCF4_Hafs_01"}"`;
      if (first?.type === "surah_header") {
        const sid = surahIdForHeader(data, lineIndex);
        inner.classList.add("surah-line");
        inner.style.fontFamily = '"QCF4_QBSML"';
        const glyph = env2.headerGlyph(sid);
        if (glyph) {
          inner.classList.add("banner-ready");
          const metric = document.createElement("span");
          metric.className = "surah-metric";
          metric.textContent = first.char;
          const banner = document.createElement("canvas");
          banner.className = "surah-banner";
          banner.dataset.glyph = glyph;
          inner.append(metric, banner);
        } else {
          inner.textContent = first.char;
        }
        inner.setAttribute("aria-label", `سورة ${env2.surahName(sid)}`);
        lineEl.appendChild(inner);
        host.appendChild(lineEl);
        continue;
      }
      if (first?.type === "bismillah") {
        inner.classList.add("bismillah-line");
        inner.style.fontFamily = `"${first.font || "QCF4_Hafs_01"}"`;
        const originalBasm = document.createElement("span");
        originalBasm.className = "bismillah-original";
        originalBasm.textContent = first.char;
        const desktopBasm = document.createElement("span");
        desktopBasm.className = "bismillah-desktop";
        desktopBasm.style.fontFamily = '"QCF4_Hafs_01"';
        desktopBasm.textContent = "";
        inner.append(originalBasm, desktopBasm);
        lineEl.appendChild(inner);
        host.appendChild(lineEl);
        continue;
      }
      for (const group of groupLineWords(line.words)) inner.appendChild(makeVerseSegment(group, env2, data.page, lineIndex + 1));
      lineEl.appendChild(inner);
      host.appendChild(lineEl);
    }
  }

  // src/reader/word-gi.mjs
  var ready = null;
  var byPage = /* @__PURE__ */ new Map();
  function build(I) {
    let page = 1;
    const put2 = (p, line, word, gi) => {
      if (!byPage.has(p)) byPage.set(p, /* @__PURE__ */ new Map());
      byPage.get(p).set(`${line}:${word}`, gi);
    };
    for (let gi = 0; gi < I.count; gi++) {
      while (page < 604 && I.page_starts[page] <= gi) page++;
      put2(I.qcf_page[gi] ?? page, I.qcf_line[gi], I.qcf_word[gi], gi);
    }
    for (const [gi, [p, line, word]] of Object.entries(I.qcf_extra || {})) put2(p, line, word, Number(gi));
  }
  function loadWordIndex() {
    if (!ready) ready = fetch("/data/words/index.json", { cache: "force-cache" }).then((r) => r.ok ? r.json() : null).then((I) => {
      if (I) build(I);
    }).catch(() => {
      ready = null;
    });
    return ready;
  }
  function wordGiAt(page, lineIndex, wordIndex2) {
    const m = byPage.get(Number(page));
    return m ? m.get(`${lineIndex}:${wordIndex2}`) : void 0;
  }

  // src/reader/engines/digitalkhatt.mjs
  function deref(map, key, sub) {
    if (!map) return void 0;
    const at = (k) => sub === void 0 ? map[k] : map[k] && map[k][sub];
    let v = at(key);
    for (let n = 0; typeof v === "string" && n < 20; n++) v = at(v);
    return typeof v === "string" ? void 0 : v;
  }
  var SVGNS = "http://www.w3.org/2000/svg";
  var ASC = 1e3;
  var LH = 1330;
  var pad = (n) => String(n).padStart(3, "0");
  var metaPromise = null;
  function loadMeta() {
    if (!metaPromise) metaPromise = fetch("/data/qiraat-mushaf/meta.json", { cache: "force-cache" }).then((r) => {
      if (!r.ok) throw new Error("meta " + r.status);
      return r.json();
    }).then((meta) => {
      installGlyphs(meta);
      return meta;
    }).catch((e) => {
      metaPromise = null;
      throw e;
    });
    return metaPromise;
  }
  function installGlyphs(meta) {
    if (document.getElementById("dk-glyphs")) return;
    const svg = document.createElementNS(SVGNS, "svg");
    svg.id = "dk-glyphs";
    svg.setAttribute("aria-hidden", "true");
    svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
    const defs = document.createElementNS(SVGNS, "defs");
    for (const [gid, d] of Object.entries(meta.glyphs)) {
      const p = document.createElementNS(SVGNS, "path");
      p.id = "dkg" + gid;
      p.setAttribute("d", d);
      defs.appendChild(p);
    }
    svg.appendChild(defs);
    document.body.appendChild(svg);
  }
  function spans(L) {
    const left = {};
    for (let j = 0; j < L.t.length; j++) {
      const t = L.t[j], x = L.g[3 * j + 1];
      if (!(t in left) || x < left[t]) left[t] = x;
    }
    const out = [];
    for (let k = 0; k < L.e.length; k += 2) {
      const t = L.e[k];
      out.push({ t, r: L.e[k + 1], l: left[t] ?? L.e[k + 1] });
    }
    return out;
  }
  var el = (name, attrs) => {
    const n = document.createElementNS(SVGNS, name);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  function wordCat(R, i, cats) {
    const segs = R.F && R.F[i];
    if (segs) {
      const c = segs.map((x) => x[1]).filter(Boolean).map((c2) => c2 === "naql" ? "hamz" : c2)[0];
      return c ? cats.indexOf(c) : 0;
    }
    return R.U && R.U[i] ? 8 : 0;
  }
  function lineSvg(L, P2, meta, first, R) {
    const W = Math.max(meta.lineUnits, L.n), MK = meta.mk;
    const svg = el("svg", { class: "dk-line", viewBox: `${-W} ${-ASC} ${W} ${LH}`, preserveAspectRatio: "xMidYMid meet" });
    const flip = el("g", { transform: "scale(1,-1)" });
    svg.appendChild(flip);
    const groups = /* @__PURE__ */ new Map();
    const groupFor = (t) => {
      if (groups.has(t)) return groups.get(t);
      const g2 = document.createElementNS(SVGNS, "g");
      const i = t >= MK ? t - MK : t;
      g2.dataset.ayah = `${P2.data.surah[i]}:${P2.data.ayah[i]}`;
      if (t < MK) {
        g2.dataset.gi = String(first + i);
        g2.setAttribute("class", "dk-w");
      } else {
        g2.dataset.head = String(first + i);
        const a = R.AM && R.AM[i];
        if (a) {
          g2.dataset.nr = String(a[0]);
          g2.dataset.nh = String(a[1]);
          g2.dataset.ty = a[2];
        }
        g2.setAttribute("class", "dk-end" + (P2.ghost.has(i) ? " ghost" : "") + (P2.added.has(i) ? " added" : ""));
      }
      flip.appendChild(g2);
      groups.set(t, g2);
      return g2;
    };
    const sp = spans(L);
    for (let k = 0; k < sp.length; k++) {
      const { t, l, r } = sp[k];
      if (t < 0) continue;
      const g2 = groupFor(t);
      const nextR = k + 1 < sp.length ? sp[k + 1].r : -L.n;
      g2.appendChild(el("rect", { class: "dk-hit", x: Math.min(nextR, r), y: -(LH - ASC), width: Math.abs(r - nextR), height: LH }));
      if (t >= MK) {
        if (P2.added.has(t - MK)) g2.appendChild(el("rect", { class: "dk-hl dk-bap", x: l - 40, y: -(LH - ASC - 30), width: r - l + 80, height: LH - 120, rx: 300 }));
        continue;
      }
      const cat = wordCat(R, t, meta.cats);
      if (cat > 0) g2.appendChild(el("rect", { class: `dk-hl dk-b${cat}`, x: l - 60, y: -(LH - ASC - 30), width: r - l + 120, height: LH - 120, rx: 120 }));
      const segs = R.F && R.F[t], snd = R.S && R.S[t] && !segs;
      if (!cat && (snd || R.W && R.W[t])) g2.appendChild(el("rect", { class: `dk-hl ${snd ? "dk-bsnd" : "dk-bwq"}`, x: l - 60, y: -(LH - ASC - 30), width: r - l + 120, height: LH - 120, rx: 120 }));
      if (snd) g2.appendChild(el("line", { class: "dk-snd", x1: l + 60, x2: r - 60, y1: -(LH - ASC - 80), y2: -(LH - ASC - 80) }));
      if (R.W && R.W[t]) {
        const y = -(LH - ASC - (snd ? 10 : 80));
        g2.appendChild(el("line", { class: "dk-wq", x1: l + 50, x2: r - 50, y1: y, y2: y }));
      }
    }
    for (let j = 0; j < L.t.length; j++) {
      const t = L.t[j], c = L.c[j];
      let cls = c ? "dk-c" + c : "";
      if (!cls && t >= 0 && t < MK && R.U && R.U[t] && !(R.F && R.F[t])) cls = "dk-c8";
      if (t >= MK && P2.added.has(t - MK)) cls = "dk-amp";
      const u = el("use", { href: "#dkg" + L.g[3 * j], x: L.g[3 * j + 1], y: L.g[3 * j + 2] });
      if (cls) u.setAttribute("class", cls);
      groupFor(t).appendChild(u);
    }
    return svg;
  }
  function createDigitalKhattEngine(env2) {
    return {
      id: "digitalkhatt",
      async prepare(page, data) {
        const [meta, P2] = await Promise.all([
          loadMeta(),
          fetch(`/data/qiraat-mushaf/pages/${pad(page)}.json`, { cache: "force-cache" }).then((r) => {
            if (!r.ok) throw new Error("page " + r.status);
            return r.json();
          }),
          env2.qcfPrepare(page, data)
        ]);
        return { meta, P: P2, data };
      },
      renderLines(host, prepared) {
        const { meta, P: P2, data } = prepared, r = env2.riwaya();
        env2.qcfRender(host, data);
        const am = deref(P2.data.AM, r) || {};
        P2.ghost = new Set(Object.entries(am).filter(([, v]) => v[2] === "-").map(([i]) => Number(i)));
        P2.added = new Set(Object.entries(am).filter(([, v]) => v[2] === "+").map(([i]) => Number(i)));
        const own = P2.lines[r] && !Array.isArray(P2.lines[r]) ? P2.lines[r] : {};
        const first = P2.data.first, D = P2.data;
        const R = { F: deref(D.F, r), S: deref(D.S, r), U: deref(D.U, r), W: deref(D.W, r), AM: deref(D.AM, r) || {} };
        let li = 0;
        for (const inner of host.querySelectorAll(".line-inner")) {
          if (inner.classList.contains("surah-line") || inner.classList.contains("bismillah-line")) continue;
          const L = (own[li] !== void 0 ? deref(P2.lines, r, li) : null) || P2.lines.hafs[li];
          li++;
          if (!L) continue;
          inner.replaceChildren(lineSvg(L, P2, meta, first, R));
          inner.classList.add("dk");
          inner.style.fontFamily = "";
        }
        host.dataset.riwaya = r;
      }
    };
  }

  // src/reader/offline-packs.mjs
  var STATUS_KEY = "zad:packs-status-v1";
  var listeners = /* @__PURE__ */ new Set();
  var env = null;
  var packStatus = null;
  var job = null;
  try {
    packStatus = JSON.parse(localStorage.getItem(STATUS_KEY) || "null");
  } catch {
  }
  var mb = (bytes) => {
    const v = bytes / 1048576;
    return "⁦" + (v >= 10 ? Math.round(v) : v.toFixed(1)) + " MB⁩";
  };
  var sizesLine = (st) => {
    const disk = st.disk || st.bytes;
    return Math.abs(disk - st.bytes) <= st.bytes * 0.05 ? `<span>حجمه ${mb(st.bytes)} ويشغل المساحة نفسها من ذاكرة الجهاز</span>` : `<span>تنزيل ${mb(st.bytes)}</span><span>يشغل ${mb(disk)} من ذاكرة الجهاز</span>`;
  };
  var esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  var STATE = { ready: "منزّل", update: "منزّل، ويوجد تحديث", partial: "منزّل جزئيًا", none: "غير منزّل" };
  var BOOK_PACK = { "al-saadi": "saadi", "al-baghawi": "baghawi", "al-qurtubi": "qurtubi" };
  var NEED = { base: "هذا الجزء", qiraat: "القراءات العشر", saadi: "تفسير السعدي", baghawi: "تفسير البغوي", qurtubi: "تفسير القرطبي" };
  function initOfflinePacks(e) {
    env = e;
  }
  var onPacksChange = (fn) => (listeners.add(fn), () => listeners.delete(fn));
  var changed = () => {
    for (const fn of listeners) fn(packStatus, job);
  };
  function packsMessage(d) {
    if (d.type === "PACKS_STATUS") {
      packStatus = { packs: d.packs, at: Date.now() };
      try {
        localStorage.setItem(STATUS_KEY, JSON.stringify(packStatus));
      } catch {
      }
      const p = d.pending;
      if (p && !(job && !job.paused)) job = { done: p.done || 0, total: p.total || 1, ids: p.ids, paused: p.reason || "offline" };
      else if (!p && job && job.paused) job = null;
    } else if (d.type === "PACKS_PROGRESS") job = { done: d.done, total: d.total, ids: d.ids, paused: null };
    else if (d.type === "PACKS_DONE") {
      if (d.paused) {
        job = { done: d.done, total: d.total, ids: d.ids, paused: d.paused };
        if (env && d.paused === "offline") env.showToast("توقف التنزيل لانقطاع الاتصال، ويكمل حين يعود");
      } else {
        job = null;
        if (env) env.showToast(d.ok ? "اكتمل التنزيل، وصار ما اخترته يعمل دون اتصال" : "لم يكتمل تنزيل بعض الملفات؛ اضغط «إكمال» حين يستقر الاتصال");
      }
    }
    changed();
  }
  var packReady = (id) => {
    const st = packStatus && packStatus.packs[id];
    return !!st && (st.state === "ready" || st.state === "update");
  };
  var offlineBlocked = (id) => !navigator.onLine && !packReady(id);
  function explainBlocked(id) {
    if (!env) return;
    const b = env.sheet("دون اتصال", `<div class="op-explain"><p>${esc(NEED[id] || "هذا الجزء")} غير منزّل على هذا الجهاز، ولا يوجد اتصال بالإنترنت الآن.</p>
    <p>اتصل بالإنترنت ليعمل مباشرة، أو نزّله ليعمل دون اتصال متى شئت.</p>
    <button type="button" class="op-primary">التنزيل للقراءة دون اتصال</button></div>`);
    b.querySelector(".op-primary").onclick = () => {
      b.remove();
      openDownloads();
    };
  }
  function ensureCtrlStyle() {
    if (document.getElementById("op-ctrl-style")) return;
    const s = document.createElement("style");
    s.id = "op-ctrl-style";
    s.textContent = `.op-prow{display:flex;align-items:center;justify-content:space-between;gap:10px}
.op-ptext{display:flex;flex-direction:column;gap:2px}
.op-why{color:var(--ui-gold,#C59A4A)}
.op-ctrl{display:inline-flex;align-items:center;gap:6px;flex:none;border:1px solid var(--ui-line,rgba(0,0,0,.12));background:var(--ui-surface-2,transparent);color:var(--ui-text,inherit);border-radius:99px;padding:7px 14px;font:inherit;font-size:13px;cursor:pointer}
.op-ctrl svg{width:15px;height:15px;fill:currentColor}
.op-ctrl[data-ctrl="resume"]{background:var(--ui-accent,#0F5C46);border-color:transparent;color:#fff}
.op-progress.paused .op-bar i{background:var(--ui-gold,#C59A4A)}`;
    document.head.appendChild(s);
  }
  function openDownloads() {
    if (!env) return;
    ensureCtrlStyle();
    env.post({ type: "PACKS_STATUS" });
    const b = env.sheet("التنزيل للقراءة دون اتصال", `<div class="op-page"><div class="op-intro">عند الاتصال بالإنترنت، يمكنك الوصول إلى كل محتويات قارئ زاد الخير. ولاستخدام القارئ دون اتصال (offline)، يمكنك تنزيل ما يناسب استخدامك:</div><div class="op-body"><div class="op-loading">جارٍ فحص ما على جهازك…</div></div></div>`);
    b.querySelector(".sheet")?.classList.add("op-sheet");
    const body = b.querySelector(".op-body");
    const pick = /* @__PURE__ */ new Set();
    let seeded = false, lastKey = "";
    const draw = () => {
      if (!b.isConnected) return off();
      if (!packStatus) return;
      const P2 = packStatus.packs, ids = Object.keys(P2);
      if (!seeded) {
        for (const id of ids) if (P2[id].state !== "ready" && (!P2[id].optional || P2[id].chosen)) pick.add(id);
        seeded = true;
      }
      if ([...pick].some((id) => P2[id].optional) && P2.base.state !== "ready") pick.add("base");
      const need = (id) => P2[id].state === "ready" ? 0 : Math.max(0, P2[id].bytes - P2[id].haveBytes);
      const total = [...pick].reduce((n, id) => n + need(id), 0);
      const row = (id) => {
        const st = P2[id], on = pick.has(id), lock = id === "base" && [...pick].some((x) => P2[x].optional && P2[x].state !== "ready");
        return `<div class="op-pack${st.state === "ready" ? " done" : ""}" data-id="${id}">
        <label class="op-check"><input type="checkbox" ${on ? "checked" : ""} ${st.state === "ready" || lock ? "disabled" : ""}><span></span></label>
        <div class="op-info"><b>${esc(st.title)}${st.optional ? "" : " <small>أساسي</small>"}</b><small>${esc(st.items.join("، "))}</small>
          <span class="op-sizes">${sizesLine(st)}</span>
          <span class="op-meta"><span class="op-state s-${st.state}">${STATE[st.state]}</span>${st.state !== "none" ? `<button type="button" class="op-del" data-del="${id}">حذف</button>` : ""}</span></div></div>`;
      };
      const busy = !!job && !job.paused, paused = !!job && !!job.paused;
      const pct = job ? Math.min(100, Math.round(job.done / Math.max(1, job.total) * 100)) : 0;
      const why = !paused ? "" : job.paused === "user" ? "متوقف مؤقتًا" : "توقف لانقطاع الاتصال، ويكمل وحده حين يعود";
      const ctrl = busy ? `<button type="button" class="op-ctrl" data-ctrl="pause" aria-label="إيقاف مؤقت"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>إيقاف مؤقت</button>` : `<button type="button" class="op-ctrl" data-ctrl="resume" aria-label="إكمال"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 12 7 18V6z"/></svg>إكمال</button>`;
      const key = JSON.stringify([ids.map((id) => [P2[id].state, P2[id].haveBytes]), [...pick], busy, paused, why, total, job && job.total]);
      const bar2 = body.querySelector(".op-bar i");
      if (key === lastKey && (!job || bar2)) {
        if (job) {
          bar2.style.width = pct + "%";
          body.querySelector(".op-pdone").textContent = `نزل ${mb(job.done)} من ${mb(job.total)}`;
          body.querySelector(".op-ppct").textContent = `⁦${pct}%⁩`;
        }
        return;
      }
      lastKey = key;
      body.innerHTML = `${row("base")}<div class="op-h">بنود اختيارية</div>${ids.filter((id) => P2[id].optional).map(row).join("")}
      ${job ? `<div class="op-progress${paused ? " paused" : ""}"><div class="op-bar"><i style="width:${pct}%"></i></div><div class="op-prow"><span class="op-ptext"><span class="op-pdone">نزل ${mb(job.done)} من ${mb(job.total)}</span><span class="op-ppct">⁦${pct}%⁩</span>${why ? `<span class="op-why">${why}</span>` : ""}</span>${ctrl}</div></div>` : ""}
      ${paused ? "" : `<button type="button" class="op-primary" ${busy || !total ? "disabled" : ""}>${busy ? "جارٍ التنزيل…" : total ? `تنزيل (${mb(total)})` : "كل ما اخترته منزّل"}</button>`}
      <div class="op-note op-used"></div>
      <div class="op-note">التلاوات منفصلة: تُنزَّل لكل سورة من زر التنزيل في مشغّل التلاوة.${navigator.onLine ? "" : " لا يوجد اتصال الآن؛ يمكن التنزيل حين يعود."}</div>`;
      body.querySelectorAll(".op-pack input").forEach((inp) => inp.onchange = () => {
        const id = inp.closest(".op-pack").dataset.id;
        if (inp.checked) pick.add(id);
        else pick.delete(id);
        draw();
      });
      body.querySelectorAll("[data-del]").forEach((x) => x.onclick = async () => {
        const id = x.dataset.del;
        if (!await confirmDelete(id)) return;
        env.post({ type: "PACKS_DELETE", ids: id === "base" ? ids : [id] });
        env.showToast("جارٍ الحذف…");
      });
      try {
        navigator.storage && navigator.storage.estimate && navigator.storage.estimate().then((e) => {
          const u = body.querySelector(".op-used");
          if (u && e && e.usage != null) u.textContent = `يشغل زاد الخير الآن ${mb(e.usage)} من ذاكرة هذا الجهاز مع التلاوات المنزّلة`;
        });
      } catch {
      }
      const ctl = body.querySelector("[data-ctrl]");
      if (ctl) ctl.onclick = () => {
        if (ctl.dataset.ctrl === "pause") {
          env.post({ type: "PACKS_PAUSE" });
          job = { ...job, paused: "user" };
          draw();
          return;
        }
        if (!navigator.onLine) {
          env.showToast("لا يوجد اتصال الآن");
          return;
        }
        job = { ...job, paused: null };
        env.post({ type: "PACKS_DOWNLOAD", ids: job.ids });
        draw();
      };
      const go2 = body.querySelector(".op-primary");
      if (go2) go2.onclick = () => {
        if (!navigator.onLine) {
          env.showToast("لا يوجد اتصال الآن");
          return;
        }
        const want = [...pick].filter((id) => P2[id].state !== "ready");
        if (!want.length) return;
        try {
          navigator.storage && navigator.storage.persist && navigator.storage.persist();
        } catch {
        }
        job = { done: 0, total: 1, ids: want };
        env.post({ type: "PACKS_DOWNLOAD", ids: want });
        draw();
      };
    };
    const confirmDelete = (id) => new Promise((resolve) => {
      const msg = id === "base" ? "سيُحذف كل ما نزّلته للقراءة دون اتصال، ومعه البنود الاختيارية. يبقى كل شيء يعمل متصلًا بالإنترنت." : `سيُحذف ${NEED[id]} من هذا الجهاز، ويبقى يعمل متصلًا بالإنترنت.`;
      const c = env.sheet("حذف من الجهاز", `<div class="op-explain"><p>${esc(msg)}</p><div class="op-actions"><button type="button" class="op-danger">حذف</button><button type="button" class="op-cancel">إلغاء</button></div></div>`);
      const done2 = (v) => {
        c.remove();
        resolve(v);
      };
      c.querySelector(".op-danger").onclick = () => done2(true);
      c.querySelector(".op-cancel").onclick = () => done2(false);
      c.addEventListener("click", (e) => {
        if (e.target === c) done2(false);
      });
    });
    const off = onPacksChange(draw);
    draw();
  }
  var noticeShown = false;
  function maybeFirstNotice() {
    if (!env || noticeShown || !navigator.onLine) return;
    if (location.pathname.startsWith("/quran-listen")) return;
    if (packReady("base")) return;
    noticeShown = true;
    const bar2 = document.createElement("div");
    bar2.className = "op-notice";
    bar2.setAttribute("role", "status");
    bar2.innerHTML = `<span>تقرأ الآن متصلًا بالإنترنت. للقراءة دون اتصال اختر ما تنزّله.</span><button type="button" class="op-notice-go">التنزيل</button><button type="button" class="op-notice-x" aria-label="إغلاق">×</button>`;
    bar2.querySelector(".op-notice-go").onclick = () => {
      bar2.remove();
      openDownloads();
    };
    bar2.querySelector(".op-notice-x").onclick = () => bar2.remove();
    document.body.appendChild(bar2);
  }

  // data/qiraat-src/terms.json
  var terms_default = {
    _about: "تعريف ألوان القراءات في دليل الألوان (نافذة الرواية). كل تعريف منقول حرفيًا من كتاب في القراءات، برابطه في الشاملة، وأغلبها لأئمة الشام: ابن الجزري (النشر، التمهيد)، والسخاوي (فتح الوصيد)، وأبو شامة. «أداء» و«عند الوقف» علامتان من زاد الخير لا مصطلحان، فشرحهما من التطبيق نفسه (app).",
    terms: {
      فرش: {
        sources: [
          { book: "فتح الوصيد في شرح القصيد — علم الدين السخاوي", where: "٢/ ٣", url: "https://shamela.ws/book/880/596", quote: "القرَّاءُ يُسمُّون ما قلَّ دَوره من الحروف: فرشاً لانتشاره. فكأنَّه انفرش، إذ كانت الأصول ينسحب حكم الواحد منها على الجميع." }
        ]
      },
      "همز ونقل": {
        sources: [
          { book: "التسهيل لعلوم التنزيل — ابن جزي", where: "١/ ١٠٧", url: "https://shamela.ws/book/30186/94", quote: "الهمزُ، وأصله التَّحقيق، ثم قد يُخفَّفُ على سبعة أوجه: إبدالٌ: واوٌ، وياء، وألف. وتسهيلٌ: بين الهمزة والواو، وبين الهمزة والياء، وبين الهمزة والألف. وإسقاطٌ." },
          { book: "التيسير في القراءات السبع — أبو عمرو الداني", where: "ص ١٦٩", url: "https://shamela.ws/book/147812/169", quote: "أن ورشا كان يلقي حركة الهمزة على الساكن قبلها؛ فيتحرّك بحركتها، وتسقط هي من اللفظ، وذلك إذا كان الساكن غير حرف مدّ ولين، وكان آخر كلمة والهمزة أول كلمة أخرى." }
        ]
      },
      إمالة: {
        sources: [
          { book: "النشر في القراءات العشر — ابن الجزري", where: "٢/ ٣٠", url: "https://shamela.ws/book/22642/528", quote: "وَالْإِمَالَةُ أَنْ تَنْحُوَ بِالْفَتْحَةِ نَحْوَ الْكَسْرَةِ وَبِالْأَلِفِ نَحْوَ الْيَاءِ كَثِيرًا وَهُوَ الْمَحْضُ. وَيُقَالُ لَهُ: الْإِضْجَاعُ، وَيُقَالُ لَهُ: الْبَطْحُ ... وَالْإِمَالَةُ الشَّدِيدَةُ يُجْتَنَبُ مَعَهَا الْقَلْبُ الْخَالِصُ وَالْإِشْبَاعُ الْمُبَالَغُ فِيهِ" }
        ]
      },
      تقليل: {
        sources: [
          { book: "النشر في القراءات العشر — ابن الجزري", where: "٢/ ٣٠", url: "https://shamela.ws/book/22642/528", quote: "وَقَلِيلًا وَهُوَ بَيْنَ اللَّفْظَيْنِ، وَيُقَالُ لَهُ أَيْضًا التَّقْلِيلُ وَالتَّلْطِيفُ وَبَيْنَ بَيْنَ ... وَالْإِمَالَةُ الْمُتَوَسِّطَةُ بَيْنَ الْفَتْحِ الْمُتَوَسِّطِ وَبَيْنَ الْإِمَالَةِ الشَّدِيدَةِ." }
        ]
      },
      صلة: {
        sources: [
          { book: "سراج القارئ المبتدي — ابن القاصح", where: "ص ٣٢", url: "https://shamela.ws/book/95577/30", quote: "أمر بضم ميم الجمع موصولا بواو للمشار إليه بالدال في قوله داركا وهو ابن كثير إذا وقع قبل حرف متحرك نحو عليهم غير معكم أينما جاءكم موسى" },
          { book: "التيسير في القراءات السبع — أبو عمرو الداني", where: "ص ١٥٥", url: "https://shamela.ws/book/147812/155", quote: "كان ابن كثير يصل هاء الكناية عن الواحد المذكّر؛ إذا انضمت وسكن ما قبلها بواو، وإذا انكسرت وسكن ما قبلها بياء، فإذا وقف حذف تلك الصلة؛ لأنها زيادة" }
        ]
      },
      مدّ: {
        sources: [
          { book: "التمهيد في علم التجويد — ابن الجزري", where: "ص ٥٤", url: "https://shamela.ws/book/8194/14", quote: "فالطبيعي هو الذي لا تقوم ذات حرف المد دونه. والعرضي هو الذي يعرض زيادة على الطبيعي، لموجب يوجبه" },
          { book: "الإتقان في علوم القرآن — السيوطي", where: "١/ ٣٣٣", url: "https://shamela.ws/book/11728/326", quote: "الْمَدُّ: عِبَارَةٌ عَنْ زِيَادَةِ مَطٍّ فِي حَرْفِ الْمَدِّ عَلَى الْمَدِّ الطَّبِيعِيِّ ... وَالْقَصْرُ: تَرْكُ تِلْكَ الزِّيَادَةِ وَإِبْقَاءُ الْمَدِّ الطَّبِيعِيِّ عَلَى حَالِهِ." }
        ]
      },
      إدغام: {
        sources: [
          { book: "النشر في القراءات العشر — ابن الجزري", where: "١/ ٢٧٤، ٢٧٥", url: "https://shamela.ws/book/22642/282", quote: "الْإِدْغَامُ هُوَ اللَّفْظُ بِحَرْفَيْنِ حَرْفًا كَالثَّانِي مُشَدَّدًا وَيَنْقَسِمُ إِلَى كَبِيرٍ وَصَغِيرٍ ... وَالصَّغِيرُ هُوَ الَّذِي يَكُونُ الْأَوَّلُ مِنْهُمَا سَاكِنًا" }
        ]
      },
      سكت: {
        sources: [
          { book: "شرح طيبة النشر لابن الجزري", where: "ص ٤٣", url: "https://shamela.ws/book/29596/40", quote: "فالسكت عبارة عن قطع الصوت زمنا دون زمن الوقف عادة من غير تنفس، وقد اختلفت عبارة أئمة القراء في التأدية بما يدل على طول زمن السكت وقصره والمشافهة تحكم ذلك بحقه" }
        ]
      },
      أداء: { app: "خط ذهبي متقطع تحت الكلمة: فيها خلاف في الأداء لا يظهر في رسم حروفها. اضغط الكلمة مطوّلًا، ثم «القراءات»، ترَ نص مركز تفسير الذي يبيّنه." },
      "عند الوقف": { app: "نقاط تحت الكلمة: تُقرأ في الوصل كحفص، ويختلف حكمها إذا وُقف عليها. اضغط الكلمة مطوّلًا، ثم «القراءات»، ترَ نص مركز تفسير الذي يبيّنه." },
      "رأس آية زائد": { app: "رأس آية تعدّه هذه الرواية ولا يعدّه حفص، فيتغيّر رقم ما بعده في السورة. اضغط العلامة مطوّلًا ترَ سبب الاختلاف." },
      "رأس آية عند حفص وحده": { app: "رأس آية يعدّه حفص ولا تعدّه هذه الرواية، فتصل الآية بما بعدها. اضغط العلامة مطوّلًا ترَ سبب الاختلاف." }
    }
  };

  // src/reader/riwaya.mjs
  var KEY = "zad:riwaya";
  var IMAMS = [
    ["نافع", [["qalun", "قالون"], ["warsh", "ورش"]]],
    ["ابن كثير", [["bazzi", "البزي"], ["qunbul", "قنبل"]]],
    ["أبو عمرو", [["duri", "الدوري"], ["susi", "السوسي"]]],
    ["ابن عامر", [["hisham", "هشام"], ["dhakwan", "ابن ذكوان"]]],
    ["عاصم", [["shubah", "شعبة"], ["hafs", "حفص"]]],
    ["حمزة", [["khalaf", "خلف"], ["khallad", "خلاد"]]],
    ["الكسائي", [["harith", "أبو الحارث"], ["durik", "الدوري"]]],
    ["أبو جعفر", [["wardan", "ابن وردان"], ["jammaz", "ابن جماز"]]],
    ["يعقوب", [["ruwais", "رويس"], ["rawh", "روح"]]],
    ["خلف العاشر", [["ishaq", "إسحاق"], ["idris", "إدريس"]]]
  ];
  var NAMES = Object.fromEntries(IMAMS.flatMap(([, rs]) => rs));
  var riwayaName = (r) => NAMES[r] || "حفص";
  var CAT_LEGEND = [["var(--c8)", "فرش"], ["var(--c5)", "همز ونقل"], ["var(--c1)", "إمالة"], ["var(--c2)", "تقليل"], ["var(--c3)", "صلة"], ["var(--c4)", "مدّ"], ["var(--c6)", "إدغام"], ["var(--c7)", "سكت"]];
  var MARK_LEGEND = [["u", "أداء"], ["wu", "عند الوقف"], ["ap", "رأس آية زائد"], ["ag", "رأس آية عند حفص وحده"]];
  var SHADE_KEY = "zad:qiraat-shade";
  var shade = true;
  try {
    shade = localStorage.getItem(SHADE_KEY) !== "0";
  } catch {
  }
  function setShade(on) {
    shade = on;
    document.documentElement.dataset.qshade = on ? "on" : "off";
    try {
      localStorage.setItem(SHADE_KEY, on ? "1" : "0");
    } catch {
    }
  }
  var current = "hafs";
  try {
    const v = localStorage.getItem(KEY);
    if (v && NAMES[v]) current = v;
  } catch {
  }
  var riwaya = () => current;
  var engineFor = (r) => r === "hafs" ? "qcf" : "digitalkhatt";
  async function setRiwaya(r) {
    if (!NAMES[r] || r === current) return;
    current = r;
    try {
      localStorage.setItem(KEY, r);
    } catch {
    }
    document.documentElement.dataset.riwaya = r;
    for (const b of document.querySelectorAll(".riwaya-btn")) b.innerHTML = label(r);
    document.dispatchEvent(new CustomEvent("zad:riwaya", { detail: r }));
    if (activeEngineId() === engineFor(r)) await refreshEngine();
    else await setActiveEngine(engineFor(r));
  }
  function initRiwaya() {
    document.documentElement.dataset.riwaya = current;
    setShade(shade);
    selectEngineAtBoot(engineFor(current));
  }
  var label = (r) => `برواية ${riwayaName(r)}<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;
  onPageHeader((meta) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "riwaya-btn";
    b.setAttribute("aria-label", "اختيار الرواية");
    b.innerHTML = label(current);
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      openPicker();
    });
    const links = meta.querySelectorAll(".page-meta-link");
    if (links.length >= 2) meta.insertBefore(b, links[1]);
    else meta.appendChild(b);
  });
  function openPicker() {
    if (document.querySelector(".riwaya-sheet")) return;
    const scrim = document.createElement("div");
    scrim.className = "riwaya-scrim";
    const sheet2 = document.createElement("div");
    sheet2.className = "riwaya-sheet";
    sheet2.setAttribute("role", "dialog");
    sheet2.setAttribute("aria-modal", "true");
    sheet2.setAttribute("aria-label", "القراءات العشر");
    sheet2.innerHTML = `<div class="rs-head"><h2>القراءات العشر</h2><span>الإمام وراوياه</span></div>
    ${IMAMS.map(([imam, rs]) => `<div class="rs-row"><span class="rs-imam">${imam}</span>${rs.map(([k, n]) => `<button type="button" class="rs-r${k === current ? " on" : ""}${k !== "hafs" && offlineBlocked("qiraat") ? " off" : ""}" data-r="${k}">${n}</button>`).join("")}</div>`).join("")}
    <div class="rs-seg" role="group" aria-label="إظهار الخلاف">${[["0", "ألوان"], ["1", "ألوان وتظليل"]].map(([v, n]) => `<button type="button" data-shade="${v}" class="${(shade ? "1" : "0") === v ? "on" : ""}" aria-pressed="${(shade ? "1" : "0") === v}">${n}</button>`).join("")}</div>
    <div class="rs-legend">${CAT_LEGEND.map(([c, n]) => `<button type="button" data-term="${n}"><i style="background:${c}"></i>${n}</button>`).join("")}${MARK_LEGEND.map(([k, n]) => `<button type="button" data-term="${n}"><i class="${k}"></i>${n}</button>`).join("")}</div>
    <div class="rs-term" hidden></div>`;
    const close = () => {
      scrim.remove();
      sheet2.remove();
      document.removeEventListener("keydown", onKey2);
    };
    sheet2._close = close;
    const onKey2 = (e) => {
      if (e.key === "Escape") close();
    };
    scrim.addEventListener("click", close);
    sheet2.addEventListener("click", (e) => {
      const tb = e.target.closest("[data-term]");
      if (tb) return showTerm(sheet2, tb);
      const sb = e.target.closest("[data-shade]");
      if (sb) {
        setShade(sb.dataset.shade === "1");
        for (const x of sheet2.querySelectorAll("[data-shade]")) {
          const on = x === sb;
          x.classList.toggle("on", on);
          x.setAttribute("aria-pressed", String(on));
        }
        return;
      }
      const b = e.target.closest("[data-r]");
      if (!b) return;
      close();
      if (b.dataset.r !== "hafs" && offlineBlocked("qiraat")) return explainBlocked("qiraat");
      setRiwaya(b.dataset.r);
    });
    document.addEventListener("keydown", onKey2);
    document.body.append(scrim, sheet2);
    sheet2.querySelector(".rs-r.on")?.focus();
  }
  var escT = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  function showTerm(sheet2, btn) {
    const box = sheet2.querySelector(".rs-term"), name = btn.dataset.term, t = terms_default.terms[name];
    const open = !box.hidden && box.dataset.term === name;
    for (const b of sheet2.querySelectorAll("[data-term]")) b.classList.toggle("on", !open && b === btn);
    if (open || !t) {
      box.hidden = true;
      return;
    }
    box.dataset.term = name;
    box.innerHTML = `<b>${escT(name)}</b>` + (t.app ? `<p>${escT(t.app)}</p>` : t.sources.map((s) => `<blockquote>${escT(s.quote)}</blockquote><a href="${escT(s.url)}" target="_blank" rel="noopener">${escT(s.book)}، ${escT(s.where)}</a>`).join(""));
    box.hidden = false;
    box.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  // src/reader/riwaya-audio.mjs
  var dataPromise = null;
  function loadRiwayaAudio() {
    if (!dataPromise) dataPromise = fetch("/data/riwaya-audio.json", { cache: "force-cache" }).then((r) => {
      if (!r.ok) throw new Error("riwaya-audio " + r.status);
      return r.json();
    }).catch((e) => {
      dataPromise = null;
      throw e;
    });
    return dataPromise;
  }
  function surahFiles(data, M, s) {
    const ev = (data.events[M] || {})[s] || {};
    const drop = new Set(ev.d || []), inner = ev.i || {}, count = data.hafs[s - 1];
    const out = [];
    let n = 0, open = false;
    for (let a = 1; a <= count; a++) {
      const files = [];
      if (s === 1 && a === 1 && drop.has(1)) {
        out.push(files);
        continue;
      }
      if (!open) {
        n++;
        open = true;
        files.push(n);
      }
      for (let k = 0; k < (inner[a] || 0); k++) {
        n++;
        files.push(n);
      }
      if (!drop.has(a)) open = false;
      out.push(files);
    }
    return out;
  }
  var cache = /* @__PURE__ */ new Map();
  function riwayaAyahFiles(data, r, s, a) {
    const rec = data.reciters[r];
    if (!rec) return null;
    const key = `${rec.count}:${s}`;
    if (!cache.has(key)) cache.set(key, surahFiles(data, rec.count, s));
    const files = cache.get(key)[a - 1] || [];
    const p = (n) => String(n).padStart(3, "0");
    return files.map((n) => `https://files.quranpedia.net/recitations/${rec.id}/${p(s)}${p(n)}.mp3`);
  }
  function riwayaAyahNumber(data, r, s, a) {
    const spec = data.display && data.display.spec[r];
    const changes = spec && data.display.by[spec][s] || [];
    let d = 0;
    for (const [from, off] of changes) {
      if (from > a) break;
      d = off;
    }
    return a + d;
  }

  // src/reader/card/data.mjs
  var BASE = globalThis.ZAD_DATA_BASE || "/data/";
  var pad2 = (n) => String(n).padStart(3, "0");
  var cache2 = /* @__PURE__ */ new Map();
  async function getJson(path) {
    if (cache2.has(path)) return cache2.get(path);
    const p = fetch(BASE + path, { cache: "force-cache" }).then((r) => r.ok ? r.json() : null).catch(() => null);
    cache2.set(path, p);
    const v = await p;
    if (v === null) cache2.delete(path);
    return v;
  }
  var qiraatPage = (page) => getJson(`qiraat/pages/${pad2(page)}.json`);
  var qiraatIndex = () => getJson("qiraat/index.json");
  var statements = () => getJson("qiraat/statements.json");
  var gharibPage = (page) => getJson(`gharib/pages/${pad2(page)}.json`);
  var drawnPage = (page) => getJson(`qiraat-mushaf/pages/${pad2(page)}.json`);
  var drawnMeta = () => getJson("qiraat-mushaf/meta.json");
  var wordIndex = () => getJson("words/index.json");
  var wordsPage = (page) => getJson(`words/pages/${pad2(page)}.json`);
  async function locate(ctx) {
    const Q = await qiraatPage(ctx.page);
    if (!Q) return null;
    const i = ctx.gi - Q.words[0][0];
    const w = Q.words[i];
    if (!w || w[0] !== ctx.gi) return null;
    return { page: ctx.page, i, surah: w[1], ayah: w[2], pos: w[3], Q };
  }
  async function wordLayers(page, gi) {
    const P2 = await wordsPage(page);
    const row = P2 && P2.words.find((w) => w[0] === gi);
    return row ? { text: row[1], meaning: row[2], irab: row[3], sarf: row[4] } : null;
  }
  async function ayahWords(page, surah, ayah) {
    const out = [];
    for (const p of [page - 1, page, page + 1]) {
      if (p < 1 || p > 604) continue;
      const Q = await qiraatPage(p);
      if (!Q) continue;
      for (const w of Q.words) if (w[1] === surah && w[2] === ayah) out.push({ gi: w[0], page: p });
    }
    return out.sort((a, b) => a.gi - b.gi);
  }
  async function ayahFirstGi(ctx, d) {
    const key = (w) => w[1] * 1e3 + w[2], here = ctx.surah * 1e3 + ctx.ayah;
    if (d > 0) {
      for (let p = ctx.page; p <= Math.min(604, ctx.page + 2); p++) {
        const Q = await qiraatPage(p);
        const w = Q && Q.words.find((w2) => key(w2) > here);
        if (w) return w[0];
      }
      return null;
    }
    let prev = null;
    for (let p = ctx.page; p >= Math.max(1, ctx.page - 2) && !prev; p--) {
      const Q = await qiraatPage(p);
      if (Q) prev = [...Q.words].reverse().find((w) => key(w) < here) || null;
    }
    if (!prev) return null;
    const words = await ayahWords(ctx.page, prev[1], prev[2]);
    return words.length ? words[0].gi : prev[0];
  }
  var mut = null;
  async function mutData() {
    if (!mut) {
      const M = await getJson("words/mutashabihat.json");
      if (!M) return null;
      mut = { ...M, byWord: /* @__PURE__ */ new Map() };
      for (const [id, occ] of Object.entries(M.phrases))
        for (const [a, b] of occ) for (let g2 = a; g2 <= b; g2++) {
          if (!mut.byWord.has(g2)) mut.byWord.set(g2, []);
          mut.byWord.get(g2).push(id);
        }
    }
    return mut;
  }
  async function mutashabihatFor(gi) {
    const M = await mutData();
    if (!M) return [];
    return (M.byWord.get(gi) || []).map((id) => ({
      id,
      occ: M.phrases[id].map(([a, b]) => {
        const [page, surah, ayah] = M.at[a];
        const words = [];
        for (let g2 = a; g2 <= b; g2++) words.push(M.words[g2]);
        return { a, b, page, surah, ayah, words };
      })
    }));
  }
  var TAFSIRS = [
    { id: "al-mukhtasar", label: "المختصر" },
    { id: "al-wajeez", label: "الوجيز" },
    { id: "al-saadi", label: "السعدي" },
    { id: "al-baghawi", label: "البغوي" },
    { id: "al-qurtubi", label: "القرطبي" }
  ];
  async function tafsir(book2, surah, ayah) {
    const r = await tafsirRecord(book2, surah, ayah);
    return r ? r.text : null;
  }
  async function tafsirRecord(book2, surah, ayah) {
    const S = await getJson(`tafsir/${book2}/${pad2(surah)}.json`);
    const rec = S && S.ayahs[ayah];
    if (!rec) return null;
    const from = rec.same || ayah, head = S.ayahs[from];
    if (!head || !head.text) return null;
    let to = from;
    while (S.ayahs[to + 1] && S.ayahs[to + 1].same === from) to++;
    return { text: head.text, from, to };
  }
  async function ayahIrab(surah, ayah) {
    const S = await getJson(`i3rab/markaz-tafsir/${pad2(surah)}.json`);
    return S && S.ayahs[ayah] ? S.ayahs[ayah].text : null;
  }
  async function nuzool(surah, ayah) {
    const N = await getJson("nuzool.json");
    return N && N.ayahs[`${surah}:${ayah}`] || null;
  }
  async function fawaed(page) {
    const F = await getJson("fawaed.json");
    return F && F.pages[page] || [];
  }
  async function surahGoals(surah) {
    const G = await getJson("surah-goals.json");
    return G && G.surahs[surah] || null;
  }
  async function ayahCounts(surah, riwaya2) {
    const [A, I] = await Promise.all([getJson("qiraat-src/ayah-count.json"), wordIndex()]);
    if (!A) return null;
    const order = A.surah_totals.order.split(""), totals = A.surah_totals.by_surah[surah];
    const rows = order.map((m, k) => ({ code: m, name: A.madhhabs[m], count: totals[k] }));
    const spec = A.riwayat[riwaya2] || "F";
    let code = spec, count = null, print = false;
    if (spec.startsWith("print:")) {
      const P2 = A.prints[spec.slice(6)];
      code = P2.base;
      print = true;
      const inSurah = (g2) => I && I.surah_starts[surah - 1] <= g2 && (surah === 114 || g2 < I.surah_starts[surah]);
      count = totals[order.indexOf(P2.base)] + P2.add.filter(inSurah).length - P2.drop.filter(inSurah).length;
    } else count = totals[order.indexOf(code)];
    return { rows, riwaya: { code, name: A.madhhabs[code], count, print } };
  }

  // src/reader/card/style.mjs
  var CSS = `
.zc-backdrop{transition:background .2s ease}
.zc-backdrop:not(.in){background:rgba(0,0,0,0)}
.zc-sheet{display:flex;flex-direction:column;max-height:82vh;transform:translateY(100%);transition:transform .24s cubic-bezier(.2,.8,.2,1);
  --c1:#6A1B9A;--c2:#E6198C;--c3:#1E3FE0;--c4:#0097A7;--c5:#F07800;--c6:#2E8B22;--c7:#7A4A1E;--c8:#D50000;--zc-diff:#C2185B}
.zc-backdrop.in .zc-sheet{transform:none}
html[data-theme="dark"] .zc-sheet{--c1:#C39BFF;--c2:#FF7AC6;--c3:#8AA4FF;--c4:#4DD8E8;--c5:#FFA040;--c6:#7BDB6E;--c7:#D6A06C;--c8:#FF6B6B;--zc-diff:#F48FB1}
.zc-sheet .sheethead{flex:none}
.zc-switch{flex:none;display:flex;flex-direction:column;gap:8px}
.zc-switch:not(:empty){padding-top:10px}
.zc-levels{background:var(--ui-surface-2);border:1px solid var(--ui-line);border-radius:14px;padding:3px;display:flex;gap:3px}
.zc-level{flex:1;min-height:38px;border:0;border-radius:11px;background:transparent;color:var(--ui-muted);font:500 12px Alexandria,system-ui,sans-serif;white-space:nowrap;padding:0 4px}
.zc-level.on{background:var(--ui-surface);color:var(--ui-accent);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.12)}
.zc-tabs{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none}
.zc-tab{flex:none;min-height:34px;border:1px solid var(--ui-line);border-radius:999px;background:transparent;color:var(--ui-text);padding:0 14px;font:500 12px Alexandria,system-ui,sans-serif;white-space:nowrap}
.zc-tab.on{background:var(--ui-accent);border-color:var(--ui-accent);color:#FFF9EA}
.zc-body{flex:1 1 auto;min-height:0;overflow-y:auto;padding:4px 0 2px}
.zc-stack{display:flex;flex-direction:column;gap:10px}
.zc-body p{margin:0;font-size:15px;line-height:1.95}
.zc-body p.tafsir{font-family:Amiri,serif;font-size:19px;line-height:2.05}
.zc-body .ref{margin:8px 0 0}
.zc-loading{padding:14px 2px 6px}
.zc-loading i{display:block;height:13px;border-radius:7px;margin:0 0 14px;background:var(--ui-surface-3);animation:zc-pulse 1.1s ease-in-out infinite alternate}
.zc-loading i:nth-child(2){width:92%}.zc-loading i:nth-child(3){width:78%}.zc-loading i:nth-child(4){width:55%}
@keyframes zc-pulse{from{opacity:.45}to{opacity:1}}
.zc-none{color:var(--ui-muted);text-align:center;padding:18px 0;font-size:13.5px}
.zc-note{font-size:11.5px;color:var(--ui-muted)}
.zc-hint{background:color-mix(in srgb,var(--ui-gold) 18%,transparent);color:var(--ui-text);border-radius:12px;padding:8px 12px;font-size:12px;margin:8px 0 4px}
.zc-h{font:400 18px/1.3 "Aref Ruqaa",serif;color:var(--ui-gold);margin-top:4px}
.zc-word{font:400 32px/1.4 Amiri,serif;color:var(--ui-accent);text-align:center}
.zc-chips+.zc-word{margin-top:10px}
.zc-form{display:flex;justify-content:center;padding-top:6px;color:var(--ui-accent)}
.zc-form-text{font:400 26px/1.6 Amiri,serif}
.zc-em{color:var(--ui-accent);font-weight:700}
.zc-fn{font-size:.72em;color:var(--ui-muted);vertical-align:.2em;padding:0 2px}
.zc-fn::before{content:"["}.zc-fn::after{content:"]"}
.zc-chips{overflow-x:auto;scrollbar-width:none}
.zc-chip{white-space:nowrap;padding:0 8px}
.zc-grp{display:flex;align-items:center;gap:12px;padding:8px;border-top:1px solid var(--ui-line);color:var(--ui-text)}
.zc-grp.me{background:var(--ui-accent-soft);border-radius:14px;border-top-color:transparent}
.zc-grp.me+.zc-grp{border-top-color:transparent}
.zc-grp .q{flex:0 0 38%;display:flex;justify-content:center;color:var(--ui-text)}
.zc-grp .who{font-size:13.5px;line-height:1.65}.zc-grp .who b{font-weight:600}.zc-grp .who small{display:block;color:var(--ui-muted);font-size:12px}
.zc-fix{display:inline-block;font-size:10.5px;border:1px solid var(--ui-gold);color:var(--ui-gold);border-radius:8px;padding:0 6px;margin-inline-start:4px}
.zc-chips{display:flex}
.zc-chips{background:var(--ui-surface-2);border:1px solid var(--ui-line);border-radius:12px;padding:3px;gap:3px}
.zc-chip{flex:1;min-height:34px;border:0;border-radius:9px;background:transparent;color:var(--ui-muted);font:500 12px Alexandria,system-ui,sans-serif}
.zc-chip.off{opacity:.38}
.zc-chip.on{background:var(--ui-surface);color:var(--ui-accent);font-weight:700;box-shadow:0 1px 3px rgba(0,0,0,.12)}
.zc-occ{display:flex;flex-direction:column;gap:2px;color:var(--ui-text);border:1px solid var(--ui-line);background:var(--ui-surface-2);border-radius:14px;padding:7px 12px;font:inherit;text-align:start}
.zc-occ.here{background:var(--ui-accent-soft);border-color:color-mix(in srgb,var(--ui-accent) 40%,transparent)}
.zc-occ .r{display:flex;justify-content:space-between;font-size:11.5px;color:var(--ui-muted)}.zc-occ .r b{color:var(--ui-text);font-weight:600}
.zc-occ .t{font:400 20px/1.75 Amiri,serif}
.zc-diff{color:var(--zc-diff)}
.zc-irab b{color:var(--ui-accent);font-weight:600}
.zc-counts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.zc-counts div{border:1px solid var(--ui-line);background:var(--ui-surface-2);border-radius:12px;padding:5px 4px;text-align:center;font-size:11px;color:var(--ui-muted);line-height:1.5}
.zc-counts div.on{border-color:var(--ui-accent);background:var(--ui-accent-soft)}
.zc-counts b{display:block;font-size:15px;color:var(--ui-text);font-weight:600}
.zc-list{margin:0;padding-inline-start:20px;display:flex;flex-direction:column;gap:4px;font-size:14px;line-height:1.8}
.zc-fawaed{display:flex;flex-direction:column;gap:6px}
.zc-fawaed p{background:var(--ui-surface-2);border-radius:12px;padding:7px 12px;font-size:14px;line-height:1.85}
.zc-foot{flex:none}
.zc-foot .tafsir-nav{margin-top:12px}
.zc-source{display:flex;align-items:center;justify-content:space-between;gap:8px}
.zc-source .source-line{flex:1;min-width:0;line-height:1.6}
.zc-acts{display:flex;align-items:center;gap:4px;flex:none}
.zc-act{width:38px;height:38px;border:0;border-radius:12px;background:transparent;color:var(--ui-accent);display:inline-flex;align-items:center;justify-content:center}
.zc-act.on{background:color-mix(in srgb,#B3261E 14%,transparent);color:#C6413A}
.zc-more{height:34px;border:1px solid var(--ui-line);border-radius:999px;background:var(--ui-surface-2);color:var(--ui-accent);display:inline-flex;align-items:center;gap:5px;padding:0 12px;font:600 11px Alexandria,system-ui,sans-serif}
.zc-rephint{display:flex;flex-wrap:nowrap;align-items:center;gap:4px;white-space:nowrap;overflow:hidden;padding:9px 12px;margin:8px 0;border-radius:12px;background:color-mix(in srgb,#B3261E 9%,transparent);color:var(--ui-text);font-size:12.5px}.zc-rephint svg{color:#C6413A;flex:none}
.zc-rep{width:26px;height:26px;border:0;border-radius:999px;background:var(--ui-surface-3);color:var(--ui-text);display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;margin-inline-start:6px}
.zc-occ .zc-rep,.zc-grp .zc-rep,.zc-counts .zc-rep{align-self:flex-start}
.zc-rep.sent{background:var(--ui-accent);color:#FFF9EA}
.zc-repform{display:flex;flex-direction:column;gap:6px;margin-top:6px;font-size:12.5px;color:var(--ui-text)}.zc-repform textarea{display:block;width:100%;box-sizing:border-box;margin-top:4px;border:1px solid var(--ui-line);border-radius:12px;padding:8px;font:inherit;background:var(--ui-surface-2);color:inherit}.zc-repform button{align-self:flex-start;min-height:40px;border:0;border-radius:12px;background:var(--ui-accent);color:#FFF9EA;padding:0 16px;font:inherit}.zc-repdone{font-size:12.5px;color:var(--ui-accent);margin-top:4px}
@media (prefers-reduced-motion:reduce){.zc-sheet,.zc-backdrop{transition:none}.zc-loading i{animation:none}}
`;
  var done = false;
  function injectStyles() {
    if (done || typeof document === "undefined") return;
    const s = document.createElement("style");
    s.id = "zad-card-styles";
    s.textContent = CSS;
    document.head.appendChild(s);
    done = true;
  }

  // src/home/config.mjs
  var SUPABASE_URL = "https://webqpbcijjbawatykoxe.supabase.co";
  var SUPABASE_KEY = "sb_publishable_51JPJ2XgwWW5l66bwqHN3Q_CJrEtyZv";

  // src/reader/card/report.mjs
  var PENDING = "zad:card-reports";
  var headers = { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY };
  async function post(report) {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/submit_content_report`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        p_device: zuDeviceId() || "unknown-device",
        p_section: report.section,
        p_location: report.where,
        p_page: report.page,
        p_word: report.gi,
        p_surah: report.surah,
        p_ayah: report.ayah,
        p_riwaya: report.riwaya,
        p_excerpt: report.text,
        p_note: report.note
      })
    });
    if (!r.ok) throw new Error(String(r.status));
    const id = await r.json();
    if (!id) return false;
    fetch(`${SUPABASE_URL}/functions/v1/report-notify`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => {
    });
    return true;
  }
  var loadPending = () => {
    try {
      return JSON.parse(localStorage.getItem(PENDING) || "[]");
    } catch {
      return [];
    }
  };
  var savePending = (list) => {
    try {
      localStorage.setItem(PENDING, JSON.stringify(list.slice(-50)));
    } catch {
    }
  };
  var reportTarget = {
    async send(report) {
      try {
        return await post(report);
      } catch {
        savePending(loadPending().concat(report));
        return true;
      }
    },
    /** إعادة ما لم يُرسل (يستدعيها القارئ عند عودة الاتصال). */
    async flush() {
      const list = loadPending(), left = [];
      for (const r of list) {
        try {
          await post(r);
        } catch {
          left.push(r);
        }
      }
      savePending(left);
    }
  };
  function reportHint() {
    const d = document.createElement("div");
    d.className = "zc-hint zc-rephint";
    d.setAttribute("role", "status");
    d.innerHTML = `<span>للإبلاغ عن خطأ، اضغط</span>${icon("warn", 15)}<span>بجانب النص الخطأ</span>`;
    return d;
  }
  function reportButton(ctx, section, target) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "zc-rep";
    b.setAttribute("aria-label", "الإبلاغ عن خطأ في هذا النص");
    b.innerHTML = icon("warn", 16);
    b.onclick = (e) => {
      e.stopPropagation();
      if (target.querySelector(".zc-repform")) return;
      const form = document.createElement("form");
      form.className = "zc-repform";
      form.innerHTML = '<label>ما الخطأ؟ (اختياري)<textarea maxlength="500" rows="2"></textarea></label><button type="submit">إرسال البلاغ</button>';
      form.onsubmit = async (ev) => {
        ev.preventDefault();
        const ok = await reportTarget.send({
          at: (/* @__PURE__ */ new Date()).toISOString(),
          section: section.id,
          where: target.dataset.report,
          page: ctx.page,
          gi: ctx.gi,
          surah: ctx.surah,
          ayah: ctx.ayah,
          riwaya: ctx.riwaya,
          text: target.textContent.slice(0, 500),
          note: form.querySelector("textarea").value.trim().slice(0, 500)
        });
        form.replaceWith(Object.assign(document.createElement("div"), { className: "zc-repdone", textContent: ok ? "شكرًا، وصل البلاغ" : "تعذّر الإرسال الآن" }));
        if (ok) {
          b.classList.add("sent");
          b.disabled = true;
        }
      };
      target.appendChild(form);
      form.querySelector("textarea").focus();
    };
    return b;
  }
  function reportToggle(root, section, ctxOf) {
    injectStyles();
    const b = document.createElement("button");
    b.type = "button";
    b.className = "zc-act";
    b.innerHTML = icon("warn", 19);
    let on = false;
    const label3 = () => {
      const t = on ? "إنهاء الإبلاغ" : "الإبلاغ عن خطأ";
      b.title = t;
      b.setAttribute("aria-label", t);
      b.classList.toggle("on", on);
    };
    b.onclick = () => {
      on = !on;
      label3();
      root.querySelector(".zc-rephint")?.remove();
      if (on) root.prepend(reportHint());
      for (const t of root.querySelectorAll("[data-report]")) {
        t.querySelectorAll(".zc-rep,.zc-repform,.zc-repdone").forEach((x) => x.remove());
        if (on) t.appendChild(reportButton(ctxOf(t), section, t));
      }
    };
    label3();
    return b;
  }

  // src/reader/card/card.mjs
  var LEVELS = [
    { id: "word", label: "الكلمة" },
    { id: "ayah", label: "الآية" },
    { id: "page", label: "الصفحة والسورة" }
  ];
  var NAV = {
    word: ["الكلمة السابقة", "الكلمة التالية"],
    ayah: ["الآية السابقة", "الآية التالية"],
    page: ["الصفحة السابقة", "الصفحة التالية"],
    occ: ["الموضع السابق", "الموضع التالي"]
  };
  var SECTIONS = [];
  function registerSection(s) {
    SECTIONS.push(s);
    SECTIONS.sort((a, b) => a.order - b.order);
  }
  var sectionById = (id) => SECTIONS.find((s) => s.id === id);
  var ICONS = {
    warn: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.01"/>',
    share: '<circle cx="18" cy="5" r="2.4"/><circle cx="6" cy="12" r="2.4"/><circle cx="18" cy="19" r="2.4"/><path d="M8.2 10.9l7.6-4.7M8.2 13.1l7.6 4.7"/>',
    more: '<rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/>'
  };
  var icon = (k, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>`;
  var el2 = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };
  var escText = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  var current2 = null;
  async function openCard(where, opts2 = {}) {
    injectStyles();
    closeCard(true);
    const first = opts2.section && sectionById(opts2.section);
    const root = el2("div", "backdrop zc-backdrop");
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.addEventListener("click", (e) => {
      if (e.target === root) closeCard();
    });
    const sheet2 = el2("section", "sheet zc-sheet");
    sheet2.innerHTML = `<div class="sheethead"><h3></h3><button type="button" class="close-sheet">إغلاق</button></div>
    <div class="zc-switch"></div><div class="zc-body zc-loading" aria-busy="true"><i></i><i></i><i></i><i></i></div><div class="zc-foot"></div>`;
    sheet2.querySelector(".sheethead h3").textContent = first ? typeof first.title === "string" ? first.title : first.label : "";
    sheet2.querySelector(".close-sheet").onclick = () => closeCard();
    root.appendChild(sheet2);
    const C = {
      root,
      sheet: sheet2,
      ctx: null,
      opts: opts2,
      report: false,
      seq: 0,
      counted: /* @__PURE__ */ new Set(),
      full: !first,
      level: first ? first.level : opts2.level || "word",
      tab: first ? { [first.level]: first.id } : {}
    };
    current2 = C;
    document.addEventListener("keydown", onKey);
    document.body.appendChild(root);
    requestAnimationFrame(() => root.classList.add("in"));
    const loc = await locate(where);
    if (current2 !== C) return null;
    if (!loc) {
      closeCard();
      return null;
    }
    C.ctx = { riwaya: "hafs", ...where, ...loc };
    try {
      await render();
    } catch (e) {
      console.error("card render failed", e);
      if (current2 === C) C.sheet.querySelector(".zc-body").replaceWith(el2("div", "zc-body", '<div class="zc-none">تعذّر عرض هذا القسم الآن</div>'));
    }
    return current2 === C ? C : null;
  }
  function closeCard(instant = false) {
    if (!current2) return;
    const C = current2, done2 = C.opts.onClose;
    current2 = null;
    document.removeEventListener("keydown", onKey);
    if (instant || !C.root.isConnected) C.root.remove();
    else {
      C.root.classList.remove("in");
      setTimeout(() => C.root.remove(), 200);
    }
    if (done2) done2();
  }
  var onKey = (e) => {
    if (e.key === "Escape") closeCard();
  };
  async function availableSections(level, ctx) {
    const out = [];
    for (const s of SECTIONS.filter((s2) => s2.level === level)) if (await s.available(ctx)) out.push(s);
    return out;
  }
  async function render() {
    const C = current2;
    if (!C) return;
    const { ctx } = C, seq = ++C.seq;
    const secs = await availableSections(C.level, ctx);
    if (C !== current2 || seq !== C.seq) return;
    const active2 = secs.find((s) => s.id === C.tab[C.level]) || secs[0];
    if (active2) C.tab[C.level] = active2.id;
    const sw = el2("div", "zc-switch");
    if (C.full) {
      const seg = el2("div", "zc-levels");
      for (const L of LEVELS) {
        const b = el2("button", "zc-level" + (L.id === C.level ? " on" : ""), L.label);
        b.type = "button";
        b.onclick = () => {
          C.level = L.id;
          render();
        };
        seg.appendChild(b);
      }
      sw.appendChild(seg);
      if (secs.length > 1) {
        const tabs = el2("div", "zc-tabs");
        tabs.setAttribute("role", "tablist");
        for (const s of secs) {
          const b = el2("button", "zc-tab" + (s === active2 ? " on" : ""), s.label);
          b.type = "button";
          b.setAttribute("role", "tab");
          b.setAttribute("aria-selected", String(s === active2));
          b.onclick = () => {
            C.tab[C.level] = s.id;
            render();
          };
          tabs.appendChild(b);
        }
        sw.appendChild(tabs);
      }
    }
    const body = el2("div", "zc-body" + (C.report ? " reporting" : ""));
    if (active2) {
      body.appendChild(await active2.render(ctx));
      if (C.report) for (const t of body.querySelectorAll("[data-report]")) t.appendChild(reportButton(ctx, active2, t));
    } else body.appendChild(el2("div", "zc-none", "لا شيء هنا لهذه الكلمة"));
    if (C.report) body.prepend(reportHint());
    for (const key of [active2 && "card." + active2.id, active2 && active2.usageKey && active2.usageKey(), C.full && "card.more"]) {
      if (key && !C.counted.has(key)) {
        C.counted.add(key);
        zuFeature(key);
      }
    }
    const foot = el2("div", "zc-foot");
    if (active2 && active2.nav !== "none") {
      const [p, n] = NAV[active2.nav || active2.level] || NAV.word;
      const nav = el2("div", "tafsir-nav");
      for (const [d, label3] of [[-1, "‹ " + p], [1, n + " ›"]]) {
        const b = el2("button", "tafsir-nav-btn", escText(label3));
        b.type = "button";
        b.onclick = () => step(active2, d);
        nav.appendChild(b);
      }
      foot.appendChild(nav);
    }
    const src = el2("div", "source zc-source");
    const line = el2("div", "source-line");
    const srcText = active2 && active2.source ? active2.source(ctx) : "";
    if (srcText) line.appendChild(el2("span", "", "المصدر: " + escText(srcText)));
    if (active2 && active2.sourceMore) {
      const m = el2("button", "tafsir-more", escText(active2.sourceMore.label));
      m.type = "button";
      m.onclick = () => active2.sourceMore.run(ctx);
      line.appendChild(m);
    }
    src.appendChild(line);
    const acts = el2("div", "zc-acts");
    const act = (k, label3, fn, on) => {
      const b = el2("button", "zc-act" + (on ? " on" : ""), icon(k, 19));
      b.type = "button";
      b.title = label3;
      b.setAttribute("aria-label", label3);
      b.onclick = fn;
      acts.appendChild(b);
    };
    if (active2 && active2.shareText) act("share", "مشاركة", () => share(active2));
    act("warn", C.report ? "إنهاء الإبلاغ" : "الإبلاغ عن خطأ", () => {
      C.report = !C.report;
      render();
    }, C.report);
    if (!C.full) {
      const more = el2("button", "zc-more", `${icon("more", 16)}<span>المزيد</span>`);
      more.type = "button";
      more.onclick = () => {
        C.full = true;
        render();
      };
      acts.appendChild(more);
    }
    src.appendChild(acts);
    foot.appendChild(src);
    if (C !== current2 || seq !== C.seq) return;
    const title = active2 ? typeof active2.title === "function" ? await active2.title(ctx) : active2.title || active2.label : "";
    if (C !== current2 || seq !== C.seq) return;
    C.sheet.querySelector(".sheethead h3").textContent = title;
    C.sheet.querySelector(".zc-switch").replaceWith(sw);
    C.sheet.querySelector(".zc-body").replaceWith(body);
    C.sheet.querySelector(".zc-foot").replaceWith(foot);
    if (body.animate) body.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 160, easing: "ease-out" });
    C.sheet.scrollTop = 0;
  }
  async function step(section, d) {
    const C = current2, I = await wordIndex();
    if (!C || !I) return;
    let target = null;
    if (section.step) target = await section.step(C.ctx, d);
    else {
      const kind = section.nav || section.level;
      if (kind === "word") {
        const gi = C.ctx.gi + d;
        if (gi >= 0 && gi < I.count) target = { gi };
      } else if (kind === "ayah") {
        const gi = await ayahFirstGi(C.ctx, d);
        if (gi != null) target = { gi };
      } else if (kind === "page") {
        const p = C.ctx.page + d;
        if (p >= 1 && p <= 604) target = { page: p, gi: I.page_starts[p - 1] };
      }
    }
    if (!target || C !== current2) return;
    await moveTo(C, target.page, target.gi);
  }
  async function moveTo(C, page, gi) {
    const I = await wordIndex();
    if (!page) {
      page = C.ctx.page;
      while (page < 604 && I.page_starts[page] <= gi) page++;
      while (page > 1 && I.page_starts[page - 1] > gi) page--;
    }
    const loc = await locate({ page, gi });
    if (!loc || C !== current2) return;
    Object.assign(C.ctx, { page, gi }, loc);
    delete C.ctx.marker;
    if (C.opts.onNavigate) C.opts.onNavigate(page, gi);
    render();
  }
  async function share(section) {
    const text = await section.shareText(current2.ctx);
    if (!text) return;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        current2.opts.toast && current2.opts.toast("نُسخ النص للمشاركة");
      }
    } catch (e) {
    }
  }
  function goTo(page, gi) {
    if (current2) return moveTo(current2, page, gi);
  }
  var isFull = () => !!(current2 && current2.full);
  function switchSection(id) {
    const s = sectionById(id);
    if (!current2 || !s) return;
    current2.level = s.level;
    current2.tab[s.level] = id;
    render();
  }
  function refresh() {
    if (current2) render();
  }

  // src/reader/card/forms.mjs
  var CAT_INDEX = { imala: 1, taqlil: 2, silah: 3, madd: 4, hamz: 5, naql: 5, idgham: 6, sakt: 7, farsh: 8 };
  var CAT_COLORS = Object.fromEntries(Object.entries(CAT_INDEX).map(([k, i]) => [k, `var(--c${i})`]));
  var SVGNS2 = "http://www.w3.org/2000/svg";
  async function formElement(page, segs, { ink = "currentColor", height = 40 } = {}) {
    const [P2, M] = await Promise.all([drawnPage(page), drawnMeta()]);
    const shaped = P2 && P2.cards && P2.cards[JSON.stringify(segs)];
    if (shaped && M) {
      const svg = document.createElementNS(SVGNS2, "svg");
      svg.setAttribute("viewBox", `${-shaped.n - 150} -1050 ${shaped.n + 300} 1500`);
      svg.setAttribute("aria-hidden", "true");
      svg.style.height = height + "px";
      svg.style.width = "auto";
      svg.style.overflow = "visible";
      const g2 = document.createElementNS(SVGNS2, "g");
      g2.setAttribute("transform", "scale(1,-1)");
      for (let j = 0; j < shaped.t.length; j++) {
        const path = document.createElementNS(SVGNS2, "path");
        path.setAttribute("d", M.glyphs[shaped.g[3 * j]] || "");
        path.setAttribute("transform", `translate(${shaped.g[3 * j + 1]},${shaped.g[3 * j + 2]})`);
        path.style.fill = shaped.c[j] ? `var(--c${shaped.c[j]})` : ink;
        g2.appendChild(path);
      }
      svg.appendChild(g2);
      return svg;
    }
    const span = document.createElement("span");
    span.className = "zc-form-text";
    for (const [text, cat] of segs) {
      const s = document.createElement("span");
      s.textContent = text;
      if (cat) s.style.color = CAT_COLORS[cat] || "";
      span.appendChild(s);
    }
    return span;
  }

  // src/reader/card/sections/util.mjs
  var esc2 = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  var AR = (n) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
  var RIWAYA_NAMES = {
    qalun: "قالون",
    warsh: "ورش",
    bazzi: "البزي",
    qunbul: "قنبل",
    duri: "الدوري عن أبي عمرو",
    susi: "السوسي",
    hisham: "هشام",
    dhakwan: "ابن ذكوان",
    shubah: "شعبة",
    hafs: "حفص",
    khalaf: "خلف عن حمزة",
    khallad: "خلاد",
    harith: "أبو الحارث",
    durik: "الدوري عن الكسائي",
    wardan: "ابن وردان",
    jammaz: "ابن جماز",
    ruwais: "رويس",
    rawh: "روح",
    ishaq: "إسحاق",
    idris: "إدريس"
  };
  var SOURCE_CENTER = "مركز تفسير للدراسات القرآنية";
  function node(html) {
    const t = document.createElement("template");
    t.innerHTML = html.trim();
    return t.content.childElementCount === 1 ? t.content.firstElementChild : wrap(t.content);
  }
  var wrap = (frag) => {
    const d = document.createElement("div");
    d.style.display = "contents";
    d.appendChild(frag);
    return d;
  };
  var para = (text, where, cls = "") => `<p data-report="${esc2(where)}"${cls ? ` class="${cls}"` : ""}>${text}</p>`;
  async function surahName(s) {
    const I = await wordIndex();
    return I && I.surah_names ? I.surah_names[s - 1] : `سورة ${AR(s)}`;
  }
  async function ref(ctx) {
    return `سورة ${await surahName(ctx.surah)} · الآية ${AR(ctx.ayah)}`;
  }
  var ayahLink = (s, a) => {
    const u = new URL(`/quran-read/${s}/`, location.origin);
    u.searchParams.set("ayah", String(a));
    return u.href;
  };
  async function shareBlock(title, body, source, ctx) {
    return `${title} (${await ref(ctx)})
${body}
المصدر: ${source}
${ayahLink(ctx.surah, ctx.ayah)}`;
  }

  // src/reader/card/sections/word.mjs
  var NO_DIFF = "لا خلاف بين القراء العشرة في هذه الكلمة";
  async function qiraatData(ctx) {
    const [IDX, ST, L] = await Promise.all([qiraatIndex(), statements(), wordLayers(ctx.page, ctx.gi)]);
    const unpack = (segs) => segs.map((s) => typeof s === "string" ? [s, null] : [s[0], IDX.cats[s[1]]]);
    const formOf = (keys) => {
      for (const k of keys) {
        const x = ctx.Q.riwayat[IDX.riwayat[k]];
        if (x && x.c[ctx.i]) return unpack(x.c[ctx.i]);
      }
      return [[L ? L.text : "", null]];
    };
    const [inw, wasl] = ctx.Q.cards[ctx.i] || [[], []];
    const rows = (ids) => ids.map((id) => {
      const [who, d, keys] = ST[id >> 1];
      return { who, d, keys, fix: id & 1, form: formOf(keys) };
    });
    const mine = ctx.Q.riwayat[ctx.riwaya] && ctx.Q.riwayat[ctx.riwaya].c[ctx.i];
    return { IDX, inw: rows(inw), wasl: rows(wasl), word: mine ? unpack(mine) : [[L ? L.text : "", null]] };
  }
  registerSection({
    id: "qiraat",
    level: "word",
    label: "القراءات",
    order: 10,
    nav: "word",
    available: () => true,
    source: () => SOURCE_CENTER,
    async render(ctx) {
      const D = await qiraatData(ctx);
      const meKey = D.IDX.riwayat.indexOf(ctx.riwaya);
      const all = D.inw.concat(D.wasl);
      const box = node(`<div class="zc-stack"></div>`);
      const big = node(`<div class="zc-form"></div>`);
      big.appendChild(await formElement(ctx.page, D.word, { height: 60, ink: "var(--ui-accent)" }));
      box.appendChild(big);
      box.appendChild(node(`<div class="ref">${esc2(await ref(ctx))} · برواية ${esc2(RIWAYA_NAMES[ctx.riwaya] || ctx.riwaya)}</div>`));
      const group = async (title, rows) => {
        if (!rows.length) return;
        box.appendChild(node(`<div class="zc-h">${title}</div>`));
        for (const r of rows) {
          const me = r.keys.includes(meKey) || !r.keys.length && !all.some((x) => x.keys.includes(meKey));
          const row = node(`<div class="zc-grp${me ? " me" : ""}" data-report="القراءات: ${esc2(r.who)}"><div class="q"></div><div class="who"><b>${esc2(r.who)}${r.fix ? '<span class="zc-fix">قاعدة</span>' : ""}</b><small>${esc2(r.d.replace(/\.$/, ""))}</small></div></div>`);
          row.querySelector(".q").appendChild(await formElement(ctx.page, r.form, { height: 40 }));
          box.appendChild(row);
        }
      };
      await group("الخلاف في الكلمة", D.inw);
      await group("عند وصلها بما بعدها", D.wasl);
      if (!all.length) box.appendChild(node(para(NO_DIFF, "القراءات: لا خلاف", "zc-none")));
      if (all.some((r) => r.fix)) box.appendChild(node(`<div class="zc-note">ما عليه «قاعدة» صُحِّح بنص المركز نفسه من نظائر الكلمة.</div>`));
      return box;
    },
    async shareText(ctx) {
      const D = await qiraatData(ctx), all = D.inw.concat(D.wasl);
      const body = all.length ? all.map((r) => `${r.who}: ${r.d}`).join("\n") : NO_DIFF + ".";
      return shareBlock(`القراءات في «${D.word.map((s) => s[0]).join("")}»`, body, SOURCE_CENTER, ctx);
    }
  });
  var PARTS = [["meaning", "المعنى", 20], ["sarf", "التصريف", 22], ["irab", "الإعراب", 24]];
  for (const [f, label3, order] of PARTS) registerSection({
    id: f,
    level: "word",
    label: label3,
    order,
    nav: "word",
    async available(ctx) {
      const L = await wordLayers(ctx.page, ctx.gi);
      return !!(L && L[f]);
    },
    source: () => SOURCE_CENTER,
    async render(ctx) {
      const L = await wordLayers(ctx.page, ctx.gi);
      const box = node(`<div class="zc-stack">${isFull() ? "" : '<div class="zc-chips"></div>'}<div class="zc-word">${esc2(L.text)}</div><div class="ref">${esc2(await ref(ctx))}</div>${para(esc2(L[f]), label3)}</div>`);
      const chips = box.querySelector(".zc-chips");
      if (chips) for (const [g2, name] of PARTS) {
        if (!L[g2]) continue;
        const b = node(`<button type="button" class="zc-chip${g2 === f ? " on" : ""}">${name}</button>`);
        b.onclick = () => switchSection(g2);
        chips.appendChild(b);
      }
      return box;
    },
    async shareText(ctx) {
      const L = await wordLayers(ctx.page, ctx.gi);
      return shareBlock(`${label3} «${L.text}»`, L[f], SOURCE_CENTER, ctx);
    }
  });

  // src/reader/card/sections/mutashabihat.mjs
  var SOURCE = "ترتيل (Tarteel)، مكتبة QUL";
  var bare = (s) => String(s).replace(/[ً-ٰٟۖ-ۭـ]/g, "").replace(/[ٱأإآ]/g, "ا");
  var hereOf = (ph, gi) => ph.occ.find((o) => gi >= o.a && gi <= o.b) || ph.occ[0];
  registerSection({
    id: "mutashabihat",
    level: "word",
    label: "المتشابهات",
    order: 30,
    nav: "occ",
    async available(ctx) {
      return (await mutashabihatFor(ctx.gi)).length > 0;
    },
    source: () => SOURCE,
    async render(ctx) {
      const phrases = await mutashabihatFor(ctx.gi);
      const box = node(`<div class="zc-stack"></div>`);
      for (const ph of phrases) {
        const here = hereOf(ph, ctx.gi);
        const differs = ph.occ.filter((o) => o.words.map(bare).join(" ") !== here.words.map(bare).join(" ")).length;
        box.appendChild(node(`<div class="ref">«${esc2(here.words.join(" "))}» في ${AR(ph.occ.length)} مواضع${differs ? `، ويخالف ${AR(differs)} منها` : ""}</div>`));
        for (const o of ph.occ) {
          const isHere = o === here;
          const text = o.words.map((w, k) => here.words[k] !== void 0 && bare(w) !== bare(here.words[k]) ? `<span class="zc-diff">${esc2(w)}</span>` : esc2(w)).join(" ");
          const name = await surahName(o.surah);
          const b = node(`<div class="zc-occ${isHere ? " here" : ""}" role="button" tabindex="0" data-report="المتشابهات: ${esc2(name)} ${o.ayah}"><span class="r"><b>${esc2(name)} ${AR(o.ayah)}</b><span>${isHere ? "هنا" : "ص " + AR(o.page)}</span></span><span class="t">${text}</span></div>`);
          if (!isHere) b.onclick = (e) => {
            if (!e.target.closest(".zc-rep,.zc-repform")) goTo(o.page, o.a + Math.max(0, ctx.gi - here.a));
          };
          box.appendChild(b);
        }
      }
      return box;
    },
    /* الموضع السابق أو التالي في العبارة الأولى، على الكلمة المقابلة للكلمة الحالية. */
    async step(ctx, d) {
      const [ph] = await mutashabihatFor(ctx.gi);
      if (!ph) return null;
      const here = hereOf(ph, ctx.gi), k = ph.occ.indexOf(here), o = ph.occ[k + d];
      if (!o) return null;
      return { page: o.page, gi: Math.min(o.b, o.a + (ctx.gi - here.a)) };
    },
    async shareText(ctx) {
      const phrases = await mutashabihatFor(ctx.gi), out = [];
      for (const ph of phrases) {
        out.push(`«${hereOf(ph, ctx.gi).words.join(" ")}»`);
        for (const o of ph.occ) out.push(`${await surahName(o.surah)} ${AR(o.ayah)}: ${o.words.join(" ")}`);
      }
      return `المتشابهات
${out.join("\n")}
المصدر: ${SOURCE}
${ayahLink(ctx.surah, ctx.ayah)}`;
    }
  });

  // src/reader/tafsir.mjs
  var TAFSIR_DATASET = Object.freeze({
    schemaVersion: 1,
    sourceId: "wahba_al_zuhayli_al_wajeez",
    title: "التفسير الوجيز للدكتور وهبة الزحيلي",
    version: "1.0.0",
    surahs: 114,
    ayahs: 6236,
    fadl: 60,
    localBase: "/data/tafsir/al-wajeez/"
  });
  var tafsirSurahCache = /* @__PURE__ */ new Map();
  var tafsirIndexCache = null;
  var tafsirIndexPromise = null;
  var tafsirFadlCache = null;
  var tafsirFadlPromise = null;
  function validTafsirSurah(data, surah) {
    if (!data || Number(data.schema_version) !== TAFSIR_DATASET.schemaVersion || data.source_id !== TAFSIR_DATASET.sourceId || Number(data.surah) !== Number(surah) || !data.ayahs || typeof data.ayahs !== "object" || Array.isArray(data.ayahs)) return false;
    const count = Number(data.ayah_count);
    return count > 0 && Object.keys(data.ayahs).length === count;
  }
  async function loadTafsirIndex() {
    if (tafsirIndexCache) return tafsirIndexCache;
    if (tafsirIndexPromise) return tafsirIndexPromise;
    tafsirIndexPromise = (async () => {
      const response = await fetch(`${TAFSIR_DATASET.localBase}index.json`, { cache: "force-cache" });
      if (!response.ok) throw new Error(`tafsir index ${response.status}`);
      const data = await response.json();
      const files = Array.isArray(data?.surah_files) ? data.surah_files : [];
      const ayahs = files.reduce((n, x) => n + (Number(x?.ayah_count) || 0), 0);
      if (Number(data?.schema_version) !== TAFSIR_DATASET.schemaVersion || data?.source_id !== TAFSIR_DATASET.sourceId || files.length !== TAFSIR_DATASET.surahs || ayahs !== TAFSIR_DATASET.ayahs || Number(data?.total_fadl_records) !== TAFSIR_DATASET.fadl) {
        throw new Error("tafsir repository integrity");
      }
      tafsirIndexCache = data;
      return data;
    })().finally(() => {
      tafsirIndexPromise = null;
    });
    return tafsirIndexPromise;
  }
  async function loadTafsirSurah(surah) {
    const s = Math.max(1, Math.min(114, Number(surah) || 1));
    if (tafsirSurahCache.has(s)) return tafsirSurahCache.get(s);
    await loadTafsirIndex();
    const url = `${TAFSIR_DATASET.localBase}${pad3(s)}.json`;
    const response = await fetch(url, { cache: "force-cache" });
    if (!response.ok) throw new Error(`tafsir ${s}`);
    const data = await response.json();
    if (!validTafsirSurah(data, s)) throw new Error(`invalid tafsir ${s}`);
    tafsirSurahCache.set(s, data);
    return data;
  }
  async function tafsirAyahRecord(key) {
    const [surah, ayah] = String(key || "").split(":").map(Number);
    if (!surah || !ayah) return null;
    const data = await loadTafsirSurah(surah);
    const record = data.ayahs?.[String(ayah)] || null;
    if (!record || typeof record.text !== "string" || !record.text.trim()) return null;
    return { surah, ayah, surahName: data.surah_name || "", ...record };
  }
  async function loadTafsirFadl() {
    if (tafsirFadlCache) return tafsirFadlCache;
    if (tafsirFadlPromise) return tafsirFadlPromise;
    tafsirFadlPromise = (async () => {
      await loadTafsirIndex();
      const response = await fetch(`${TAFSIR_DATASET.localBase}fadl.json`, { cache: "force-cache" });
      if (!response.ok) throw new Error(`tafsir fadl ${response.status}`);
      const data = await response.json(), map = /* @__PURE__ */ new Map();
      if (Number(data?.count) !== TAFSIR_DATASET.fadl || !Array.isArray(data?.records)) throw new Error("tafsir fadl integrity");
      for (const record of data.records) {
        for (const surah of record.applies_to_surahs || []) {
          const s = Number(surah);
          if (s >= 1 && s <= 114 && !map.has(s)) map.set(s, record);
        }
      }
      tafsirFadlCache = map;
      return map;
    })().finally(() => {
      tafsirFadlPromise = null;
    });
    return tafsirFadlPromise;
  }
  async function tafsirFadlForSurah(surah) {
    return (await loadTafsirFadl()).get(Number(surah)) || null;
  }

  // src/reader/card/sections/ayah.mjs
  var TAFSIR_SOURCE = {
    "al-mukhtasar": `المختصر في تفسير القرآن الكريم، ${SOURCE_CENTER}`,
    "al-saadi": `تفسير السعدي، عن ${SOURCE_CENTER}`,
    "al-wajeez": "التفسير الوجيز، د. وهبة الزحيلي",
    "al-baghawi": `معالم التنزيل للبغوي، عن ${SOURCE_CENTER}`,
    "al-qurtubi": "الجامع لأحكام القرآن للقرطبي، عن ترتيل (مكتبة QUL)"
  };
  var BOOK_KEY = "zad:tafsir-book";
  var book = "al-wajeez";
  try {
    const b = localStorage.getItem(BOOK_KEY);
    if (TAFSIRS.some((t) => t.id === b)) book = b;
  } catch {
  }
  var rich = (text) => esc2(text).replace(/_([^_\n]+)_/g, '<span class="zc-em">$1</span>').replace(/\[\[([^\]]+)\]\]/g, '<span class="zc-fn">$1</span>').replace(/﴿([^﴾]+)﴾/g, '<span class="zc-em">﴿$1﴾</span>');
  var paras = (text, where, fmt = esc2, cls = "") => text.split(/\n+/).filter(Boolean).map((t) => para(fmt(t), where, cls)).join("");
  registerSection({
    id: "tafsir",
    level: "ayah",
    label: "التفسير",
    order: 10,
    nav: "ayah",
    title: () => TAFSIRS.find((t) => t.id === book).id === "al-wajeez" ? "التفسير الوجيز" : "التفسير",
    available: () => true,
    source: () => TAFSIR_SOURCE[book],
    usageKey: () => "tafsir." + book,
    get sourceMore() {
      return book === "al-wajeez" ? { label: "اقرأ المزيد", run: () => window.dispatchEvent(new CustomEvent("zad:tafsir-author")) } : null;
    },
    async render(ctx) {
      const rec = await tafsirRecord(book, ctx.surah, ctx.ayah), text = rec && rec.text;
      const label3 = TAFSIRS.find((t) => t.id === book).label;
      const range = rec && rec.to > rec.from ? `<div class="zc-note">تفسير الآيات ${AR(rec.from)}–${AR(rec.to)} معًا</div>` : "";
      let fadl = "";
      if (book === "al-wajeez") {
        try {
          const f = await tafsirFadlForSurah(ctx.surah);
          if (f && f.text) fadl = `<details class="tafsir-fadl"><summary>فضل سورة ${esc2(await surahName(ctx.surah))}</summary><div class="tafsir-fadl-text">${esc2(f.text)}</div></details>`;
        } catch {
        }
      }
      const box = node(`<div class="zc-stack">
      <div class="zc-chips"></div>
      <div class="ref">${esc2(await ref(ctx))}</div>
      ${range}${text ? paras(text, `التفسير: ${label3}`, rich, "tafsir") : `<div class="zc-none">${offlineBlocked(BOOK_PACK[book] || "base") ? "هذا التفسير غير منزّل، ولا يوجد اتصال الآن. نزّله من «التنزيل للقراءة دون اتصال» في خيارات الفهرس." : "تعذّر تحميل التفسير الآن"}</div>`}
      ${fadl}</div>`);
      const chips = box.querySelector(".zc-chips");
      for (const t of TAFSIRS) {
        const pack = BOOK_PACK[t.id] || "base", blocked = offlineBlocked(pack);
        const b = node(`<button type="button" class="zc-chip${t.id === book ? " on" : ""}${blocked ? " off" : ""}">${esc2(t.label)}</button>`);
        b.onclick = () => {
          if (blocked) return explainBlocked(pack);
          book = t.id;
          try {
            localStorage.setItem(BOOK_KEY, book);
          } catch {
          }
          refresh();
        };
        chips.appendChild(b);
      }
      return box;
    },
    async shareText(ctx) {
      const text = await tafsir(book, ctx.surah, ctx.ayah);
      return text && shareBlock(`التفسير ${TAFSIRS.find((t) => t.id === book).label}`, text.replace(/_([^_\n]+)_/g, "$1").replace(/\[\[([^\]]+)\]\]/g, "($1)"), TAFSIR_SOURCE[book], ctx);
    }
  });
  registerSection({
    id: "ayah-irab",
    level: "ayah",
    label: "الإعراب",
    title: "إعراب الآية",
    order: 20,
    nav: "ayah",
    async available(ctx) {
      return !!await ayahIrab(ctx.surah, ctx.ayah);
    },
    source: () => SOURCE_CENTER,
    async render(ctx) {
      const text = await ayahIrab(ctx.surah, ctx.ayah);
      const body = text.split(/\n+/).filter(Boolean).map((l, k) => {
        if (k === 0 && /^\{.*\}$/.test(l.trim())) return "";
        const m = l.match(/^([^:]{1,40}):\s*(.*)$/);
        return para(m ? `<b>${esc2(m[1])}:</b> ${esc2(m[2])}` : esc2(l), "إعراب الآية");
      }).join("");
      return node(`<div class="zc-stack zc-irab"><div class="ref">${esc2(await ref(ctx))}</div>${body}</div>`);
    },
    async shareText(ctx) {
      return shareBlock("إعراب الآية", await ayahIrab(ctx.surah, ctx.ayah) || "", SOURCE_CENTER, ctx);
    }
  });
  async function sarfRows(ctx) {
    const rows = [];
    for (const w of await ayahWords(ctx.page, ctx.surah, ctx.ayah)) {
      const L = await wordLayers(w.page, w.gi);
      if (L && L.sarf) rows.push(L.sarf);
    }
    return rows;
  }
  registerSection({
    id: "ayah-sarf",
    level: "ayah",
    label: "التصريف",
    title: "تصريف كلمات الآية",
    order: 30,
    nav: "ayah",
    available: () => true,
    source: () => SOURCE_CENTER,
    async render(ctx) {
      const rows = await sarfRows(ctx);
      return node(`<div class="zc-stack"><div class="ref">${esc2(await ref(ctx))}</div>${rows.map((r) => para(esc2(r), "تصريف الآية")).join("")}</div>`);
    },
    async shareText(ctx) {
      return shareBlock("تصريف كلمات الآية", (await sarfRows(ctx)).join("\n"), SOURCE_CENTER, ctx);
    }
  });
  registerSection({
    id: "nuzool",
    level: "ayah",
    label: "أسباب النزول",
    order: 40,
    nav: "ayah",
    async available(ctx) {
      return !!await nuzool(ctx.surah, ctx.ayah);
    },
    source: () => SOURCE_CENTER,
    async render(ctx) {
      const text = await nuzool(ctx.surah, ctx.ayah);
      return node(`<div class="zc-stack"><div class="ref">${esc2(await ref(ctx))}</div>${paras(text, "أسباب النزول")}</div>`);
    },
    async shareText(ctx) {
      return shareBlock("أسباب النزول", await nuzool(ctx.surah, ctx.ayah), SOURCE_CENTER, ctx);
    }
  });

  // src/reader/card/sections/page.mjs
  var SOURCE2 = `${SOURCE_CENTER}، وعدد الآي من الموسوعة القرآنية ومصاحف المجمع`;
  registerSection({
    id: "page-surah",
    level: "page",
    label: "الفوائد والمقاصد",
    order: 10,
    nav: "page",
    available: () => true,
    source: () => SOURCE2,
    async render(ctx) {
      const [F, G, C, name] = await Promise.all([fawaed(ctx.page), surahGoals(ctx.surah), ayahCounts(ctx.surah, ctx.riwaya), surahName(ctx.surah)]);
      let html = "";
      if (F.length) html += `<div class="zc-h">من فوائد الصفحة ${AR(ctx.page)}</div><div class="zc-fawaed">${F.map((f) => para(esc2(f), `فوائد الصفحة ${ctx.page}`)).join("")}</div>`;
      if (G) html += `<div class="zc-h">مقاصد سورة ${esc2(name)}</div>${para(esc2(G), "مقاصد السورة")}`;
      if (C) {
        html += `<div class="zc-h">عدد آياتها</div><div class="zc-counts" data-report="عدد آيات سورة ${esc2(name)}">${C.rows.map((r) => `<div class="${r.code === C.riwaya.code ? "on" : ""}"><b>${AR(r.count)}</b>${esc2(r.name)}</div>`).join("")}</div>`;
        html += `<div class="ref">${esc2(RIWAYA_NAMES[ctx.riwaya] || ctx.riwaya)} على العدّ ${esc2(C.riwaya.name)}${C.riwaya.print ? "، كما في مصحف المجمع للرواية" : ""}: ${AR(C.riwaya.count)} آية</div>`;
      }
      return node(`<div class="zc-stack">${html}</div>`);
    },
    async shareText(ctx) {
      const [F, G, name] = await Promise.all([fawaed(ctx.page), surahGoals(ctx.surah), surahName(ctx.surah)]);
      const parts = [];
      if (F.length) parts.push(`من فوائد الصفحة ${AR(ctx.page)}:
${F.map((f) => "• " + f).join("\n")}`);
      if (G) parts.push(`مقاصد سورة ${name}:
${G}`);
      return `${parts.join("\n\n")}
المصدر: ${SOURCE_CENTER}
${ayahLink(ctx.surah, ctx.ayah)}`;
    }
  });

  // src/reader/card/sections/count.mjs
  var SOURCE3 = "الموسوعة القرآنية عن «البيان» للداني و«الفرائد الحسان»، ومصاحف مجمع الملك فهد";
  var clean = (w) => String(w).replace(/[ۖۗۚۛۙۘ]/g, "");
  async function lines(ctx) {
    const { nr, nh, ty } = ctx.marker, r = ctx.riwaya;
    const M = r === "hafs" ? null : await drawnMeta();
    const nm = r === "hafs" ? "حفص" : RIWAYA_NAMES[r] || r;
    const head = `سورة ${await surahName(ctx.surah)} · ${nr ? `الآية ${AR(nr)}` : "ليست رأس آية"}`;
    const out = [], prev = [];
    if (r === "hafs") out.push("عدّ حفص: الكوفي (٦٢٣٦ آية).");
    else {
      if (ty === "+") out.push(`هنا رأس آية عند ${nm}، وليس رأس آية عند حفص.`);
      else if (ty === "-") out.push(`هنا رأس الآية ${AR(nh)} عند حفص، وليس رأس آية عند ${nm}؛ الآية عنده تكمل بعده.`);
      else if (nr !== nh) out.push(`هي الآية ${AR(nh)} عند حفص.`);
      else out.push(`رقمها عند ${nm} وحفص واحد.`);
      const diffs = ((M && M.sdiff[r] || {})[ctx.surah] || []).filter((d) => d[0] < ctx.gi);
      if (nr && nr !== nh) for (const [, h, w, t] of diffs) prev.push(`«${clean(w)}» (الآية ${AR(h)} عند حفص): ${t === "+" ? "رأس آية عنده" : "ليست رأس آية عنده"}`);
      out.push(`عدّ ${nm}: ${M ? M.count[r] : ""}.`);
    }
    return { head, out, prev };
  }
  registerSection({
    id: "ayah-count",
    level: "ayah",
    label: "علامة الآية",
    title: "علامة الآية",
    order: 50,
    nav: "none",
    available: (ctx) => !!ctx.marker,
    source: () => SOURCE3,
    async render(ctx) {
      const L = await lines(ctx);
      const [first, ...rest] = L.out, last = rest.pop();
      let html = `<div class="ref">${esc2(L.head)}</div>${para(esc2(first), "علامة الآية")}`;
      for (const t of rest) html += para(esc2(t), "علامة الآية");
      if (L.prev.length) html += `<div class="zc-h">سبب اختلاف الرقم عن حفص في السورة قبل هذا الموضع</div><ul class="zc-list" data-report="علامة الآية: مواضع الخلاف قبلها">${L.prev.map((t) => `<li>${esc2(t)}</li>`).join("")}</ul>`;
      if (last) html += para(esc2(last), "علامة الآية: عدّ الرواية");
      return node(`<div class="zc-stack">${html}</div>`);
    },
    async shareText(ctx) {
      const L = await lines(ctx);
      return [L.head, ...L.out.slice(0, -1), ...L.prev.map((t) => "• " + t), ...L.out.slice(-1), `المصدر: ${SOURCE3}`, ayahLink(ctx.surah, ctx.ayah)].filter(Boolean).join("\n");
    }
  });

  // src/reader/card/index.mjs
  var wordText = async (page, gi) => (await wordLayers(page, gi))?.text || "";
  var hasMutashabihat = async (gi) => (await mutashabihatFor(gi)).length > 0;

  // src/reader/hafiz.mjs
  var KEY2 = "zad:hafiz-words";
  var HIGHLIGHTS = [
    { id: 1, name: "أصفر" },
    { id: 2, name: "أخضر" },
    { id: 3, name: "أزرق" },
    { id: 4, name: "وردي" }
  ];
  var marks = null;
  var listeners2 = /* @__PURE__ */ new Set();
  function load() {
    if (marks) return marks;
    try {
      marks = JSON.parse(localStorage.getItem(KEY2) || "{}") || {};
    } catch {
      marks = {};
    }
    return marks;
  }
  function save(gi) {
    try {
      localStorage.setItem(KEY2, JSON.stringify(marks));
    } catch {
    }
    for (const fn of listeners2) fn(gi);
  }
  function update(gi, patch, meta = {}) {
    const m = load(), cur = { ...m[gi] || {}, ...meta, ...patch, t: Date.now() };
    if (!cur.c) delete cur.c;
    if (!cur.n) delete cur.n;
    if (cur.c || cur.n) m[gi] = cur;
    else delete m[gi];
    save(gi);
  }
  var markOf = (gi) => load()[gi] || null;
  function setHighlight(gi, c, meta) {
    if (c && (markOf(gi)?.c || 0) !== c) zuFeature("hafiz.highlight");
    update(gi, { c: c || 0 }, meta);
  }
  function setNote(gi, text, meta) {
    const n = String(text || "").trim().slice(0, 2e3);
    if (n && (markOf(gi)?.n || "") !== n) zuFeature("hafiz.note");
    update(gi, { n }, meta);
  }
  var allMarks = () => Object.entries(load()).map(([gi, v]) => ({ gi: Number(gi), ...v })).sort((a, b) => a.gi - b.gi);
  var onMarksChange = (fn) => {
    listeners2.add(fn);
    return () => listeners2.delete(fn);
  };
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY2 && e.key !== null) return;
    marks = null;
    for (const fn of listeners2) fn(null);
  });
  function decorateMarks(root) {
    const m = load();
    for (const el3 of root.querySelectorAll("[data-gi]")) {
      const k = m[el3.dataset.gi];
      for (const h of HIGHLIGHTS) el3.classList.toggle("hz-c" + h.id, !!k && k.c === h.id);
      el3.classList.toggle("hz-note", !!(k && k.n));
    }
  }

  // src/reader/page-layers.mjs
  var layers = /* @__PURE__ */ new Map();
  function addPageLayer(name, apply2) {
    layers.set(name, apply2);
  }
  var loadedPages = () => [...document.querySelectorAll('.page[data-loaded="1"]')];
  function applyPageLayers(root) {
    for (const [name, apply2] of layers) run(name, apply2, root);
  }
  function refreshPageLayer(name) {
    const apply2 = layers.get(name);
    if (apply2) loadedPages().forEach((root) => run(name, apply2, root));
  }
  function run(name, apply2, root) {
    try {
      const r = apply2(root);
      if (r && typeof r.catch === "function") r.catch((e) => console.warn(`page layer ${name}:`, e));
    } catch (e) {
      console.warn(`page layer ${name}:`, e);
    }
  }

  // src/reader/stop-mark.mjs
  var KEY3 = "zad:stop-mark";
  function stopMark() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY3) || "null");
      return v && typeof v.ayah === "string" && Number(v.page) >= 1 ? v : null;
    } catch {
      return null;
    }
  }
  function setStopMark(v) {
    try {
      if (v) localStorage.setItem(KEY3, JSON.stringify({ page: Number(v.page), ayah: v.ayah, savedAt: Number(v.savedAt) || Date.now() }));
      else localStorage.removeItem(KEY3);
    } catch {
      return false;
    }
    refreshPageLayer("stop-mark");
    return true;
  }
  function decorateStopMark(root) {
    root.querySelectorAll(".stop-mark").forEach((e) => e.classList.remove("stop-mark"));
    const m = stopMark();
    if (!m) return;
    const k = String(m.ayah).replace(/[^0-9:]/g, "");
    root.querySelectorAll(`.word.end[data-ayah="${k}"]`).forEach((e) => {
      e.classList.add("stop-mark");
      if (e.classList.contains("word")) medallion(e);
    });
  }
  function medallion(el3) {
    ensureFilter();
    el3.dataset.ink = el3.textContent;
    const draw = () => {
      const cs = getComputedStyle(el3), fs = parseFloat(cs.fontSize), r = el3.getBoundingClientRect();
      if (!fs || !r.width) return;
      const k = 3, c = document.createElement("canvas");
      c.width = Math.ceil(r.width * k);
      c.height = Math.ceil(r.height * k);
      const x = c.getContext("2d");
      const probe = document.createElement("span");
      probe.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
      el3.appendChild(probe);
      const base = probe.getBoundingClientRect().top - r.top;
      probe.remove();
      x.scale(k, k);
      x.font = `${cs.fontSize} ${cs.fontFamily}`;
      x.fillText(el3.dataset.ink, 0, base);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width, x1 = -1, y0 = c.height, y1 = -1;
      for (let y = 0; y < c.height; y++) for (let i = 0; i < c.width; i++)
        if (d[(y * c.width + i) * 4 + 3] > 40) {
          if (i < x0) x0 = i;
          if (i > x1) x1 = i;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      if (x1 < 0) return;
      const em = (v) => (v / k / fs).toFixed(3) + "em";
      el3.style.setProperty("--sm-x", em((x0 + x1) / 2));
      el3.style.setProperty("--sm-y", em((y0 + y1) / 2));
      el3.style.setProperty("--sm-r", em(Math.min(x1 - x0, y1 - y0) / 2 * 0.9));
    };
    if (document.fonts?.check?.(`16px ${getComputedStyle(el3).fontFamily}`) === false) document.fonts.ready.then(() => requestAnimationFrame(draw));
    else requestAnimationFrame(draw);
  }
  function ensureFilter() {
    if (document.getElementById("zk-stop")) return;
    const box = document.createElement("div");
    box.setAttribute("aria-hidden", "true");
    box.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
    box.innerHTML = '<svg width="0" height="0"><filter id="zk-stop" color-interpolation-filters="sRGB"><feFlood flood-color="#E4C980"/><feComposite in2="SourceAlpha" operator="in"/></filter></svg>';
    document.body.append(box);
  }
  addPageLayer("stop-mark", decorateStopMark);
  window.addEventListener("storage", (e) => {
    if (e.key === KEY3 || e.key === null) refreshPageLayer("stop-mark");
  });

  // src/reader/ayah-marks.mjs
  var outermost = (el3, k) => !el3.parentElement?.closest(`[data-ayah="${k}"]`);
  function ayahElements(k, root = document) {
    if (!k) return [];
    return [...root.querySelectorAll(`[data-ayah="${k}"]`)].filter((el3) => outermost(el3, k));
  }
  function ayahAt(node2) {
    const word = node2?.closest?.("[data-ayah]");
    if (!word) return null;
    const k = word.dataset.ayah;
    let anchor = word;
    while (anchor.parentElement?.closest(`[data-ayah="${k}"]`)) anchor = anchor.parentElement.closest(`[data-ayah="${k}"]`);
    const gi = node2.closest("[data-gi]");
    return { ayah: k, gi: gi ? Number(gi.dataset.gi) : null, anchor, word: gi || word };
  }
  function clearAyahHighlight(root = document) {
    root.querySelectorAll("[data-ayah].selected").forEach((x) => x.classList.remove("selected"));
  }
  function highlightAyah(k, root = document) {
    for (const el3 of ayahElements(k, root)) el3.classList.add("selected");
  }

  // src/reader/player-state.mjs
  var playbackHooks = { afterAyah: null, rangeEnd: null };
  var playback = {
    reciter: null,
    /* القارئ المختار */
    /* المقطع الجاري: السورة، ومن آية إلى آية، والآية الحالية، والتكرار، والسرعة */
    play: { surah: 1, from: 1, to: 1, current: 1, repeatAyah: 1, repeatAyahLeft: 1, repeatGroup: 1, repeatGroupLeft: 1, repeatSurah: 1, repeatSurahLeft: 1, speed: 1 },
    continuousMode: false,
    /* التلاوة المتصلة إلى ما بعد المقطع */
    continuousStopRef: null,
    repeatMode: "off",
    /* التلاوات المؤقتة (ملف للسورة وتوقيت لكل آية) */
    activeSegment: null,
    activeTimingRows: null,
    activeTimingSurah: 0,
    segmentAdvancing: false,
    mp3ReadsPromise: null,
    /* طلب التشغيل الجاري وإعادة المحاولة عند تعثّر الملف */
    playbackRequestId: 0,
    playbackWanted: false,
    audioRetryTimer: null,
    audioRetryKey: "",
    audioRetryCount: 0,
    resumeAt: 0,
    lastPlayingAt: 0,
    /* ما يُهيَّأ مسبقًا للآية أو السورة التالية، والبسملة قبل السورة */
    primedEveryAyahSrc: "",
    primedTimedSurahSrc: "",
    pendingSurahBasmala: false,
    basmalaFallbackTarget: null,
    /* مؤقت النوم */
    sleepTimerId: null,
    sleepDeadline: 0,
    sleepAfterSurah: false,
    /* شريط التقدّم يُسحب الآن (لا يُحدَّث من الصوت أثناء السحب) */
    progressSeeking: false,
    /* رواية غير حفص: ملفات الآيات الباقية من المقطع، وأول ملف فيه */
    riwayaRest: [],
    riwayaFirst: "",
    /* صفحة الاستماع: ما يُشغَّل بعد تحميل القارئ، والموضع الذي يُنتقل إليه بعد تحميل الملف،
       والسورة أو المقطع المطلوب من الرابط */
    listenPending: null,
    listenSeekAfterLoad: null,
    listenTarget: null,
    /* سورة شُغّلت من «المفضلة» أو «المنزّلة»: تتبعها التي بعدها في ترتيب المستخدم (اقتراح أيمن).
       seqKind: "f" أو "d"، للوسم فوق اسم السورة ورسائل الأطراف. */
    seqList: null,
    seqKind: "",
    /* قائمة التشغيل */
    playbackQueue: [],
    queueActive: false,
    queueIndex: -1
  };

  // src/reader/quran-structure.mjs
  var TOTAL_PAGES = 604;
  var JUZ_PAGES = [[1, 21], [22, 41], [42, 61], [62, 81], [82, 101], [102, 121], [122, 141], [142, 161], [162, 181], [182, 201], [202, 221], [222, 241], [242, 261], [262, 281], [282, 301], [302, 321], [322, 341], [342, 361], [362, 381], [382, 401], [402, 421], [422, 441], [442, 461], [462, 481], [482, 501], [502, 521], [522, 541], [542, 561], [562, 581], [582, 604]];
  var LOCAL_HIZB_QUARTERS = [[1, 1, 1], [2, 26, 5], [2, 44, 7], [2, 60, 9], [2, 75, 11], [2, 92, 14], [2, 106, 17], [2, 124, 19], [2, 142, 22], [2, 158, 24], [2, 177, 27], [2, 189, 29], [2, 203, 32], [2, 219, 34], [2, 233, 37], [2, 243, 39], [2, 253, 42], [2, 263, 44], [2, 272, 46], [2, 283, 49], [3, 15, 51], [3, 33, 54], [3, 52, 56], [3, 75, 59], [3, 93, 62], [3, 113, 64], [3, 133, 67], [3, 153, 69], [3, 171, 72], [3, 186, 74], [4, 1, 77], [4, 12, 79], [4, 24, 82], [4, 36, 84], [4, 58, 87], [4, 74, 89], [4, 88, 92], [4, 100, 94], [4, 114, 97], [4, 135, 100], [4, 148, 102], [4, 163, 104], [5, 1, 106], [5, 12, 109], [5, 27, 112], [5, 41, 114], [5, 51, 117], [5, 67, 119], [5, 82, 121], [5, 97, 124], [5, 109, 126], [6, 13, 129], [6, 36, 132], [6, 59, 134], [6, 74, 137], [6, 95, 140], [6, 111, 142], [6, 127, 144], [6, 141, 146], [6, 151, 148], [7, 1, 151], [7, 31, 154], [7, 47, 156], [7, 65, 158], [7, 88, 162], [7, 117, 164], [7, 142, 167], [7, 156, 170], [7, 171, 173], [7, 189, 175], [8, 1, 177], [8, 22, 179], [8, 41, 182], [8, 61, 184], [9, 1, 187], [9, 19, 189], [9, 34, 192], [9, 46, 194], [9, 60, 196], [9, 75, 199], [9, 93, 201], [9, 111, 204], [9, 122, 206], [10, 11, 209], [10, 26, 212], [10, 53, 214], [10, 71, 217], [10, 90, 219], [11, 6, 222], [11, 24, 224], [11, 41, 226], [11, 61, 228], [11, 84, 231], [11, 108, 233], [12, 7, 236], [12, 30, 238], [12, 53, 242], [12, 77, 244], [12, 101, 247], [13, 5, 249], [13, 19, 252], [13, 35, 254], [14, 10, 256], [14, 28, 259], [15, 1, 262], [15, 50, 264], [16, 1, 267], [16, 30, 270], [16, 51, 272], [16, 75, 275], [16, 90, 277], [16, 111, 280], [17, 1, 282], [17, 23, 284], [17, 50, 287], [17, 70, 289], [17, 99, 292], [18, 17, 295], [18, 32, 297], [18, 51, 299], [18, 75, 302], [18, 99, 304], [19, 22, 306], [19, 59, 309], [20, 1, 312], [20, 55, 315], [20, 83, 317], [20, 111, 319], [21, 1, 322], [21, 29, 324], [21, 51, 326], [21, 83, 329], [22, 1, 332], [22, 19, 334], [22, 38, 336], [22, 60, 339], [23, 1, 342], [23, 36, 344], [23, 75, 347], [24, 1, 350], [24, 21, 352], [24, 35, 354], [24, 53, 356], [25, 1, 359], [25, 21, 362], [25, 53, 364], [26, 1, 367], [26, 52, 369], [26, 111, 371], [26, 181, 374], [27, 1, 377], [27, 27, 379], [27, 56, 382], [27, 82, 384], [28, 12, 386], [28, 29, 389], [28, 51, 392], [28, 76, 394], [29, 1, 396], [29, 26, 399], [29, 46, 402], [30, 1, 404], [30, 31, 407], [30, 54, 410], [31, 22, 413], [32, 11, 415], [33, 1, 418], [33, 18, 420], [33, 31, 422], [33, 51, 425], [33, 60, 426], [34, 10, 429], [34, 24, 431], [34, 46, 433], [35, 15, 436], [35, 41, 439], [36, 28, 442], [36, 60, 444], [37, 22, 446], [37, 83, 449], [37, 145, 451], [38, 21, 454], [38, 52, 456], [39, 8, 459], [39, 32, 462], [39, 53, 464], [40, 1, 467], [40, 21, 469], [40, 41, 472], [40, 66, 474], [41, 9, 477], [41, 25, 479], [41, 47, 482], [42, 13, 484], [42, 27, 486], [42, 51, 488], [43, 24, 491], [43, 57, 493], [44, 17, 496], [45, 12, 499], [46, 1, 502], [46, 21, 505], [47, 10, 507], [47, 33, 510], [48, 18, 513], [49, 1, 515], [49, 14, 517], [50, 27, 519], [51, 31, 522], [52, 24, 524], [53, 26, 526], [54, 9, 529], [55, 1, 531], [56, 1, 534], [56, 75, 536], [57, 16, 539], [58, 1, 542], [58, 14, 544], [59, 11, 547], [60, 7, 550], [62, 1, 553], [63, 4, 554], [65, 1, 558], [66, 1, 560], [67, 1, 562], [68, 1, 564], [69, 1, 566], [70, 19, 569], [72, 1, 572], [73, 20, 575], [75, 1, 577], [76, 19, 579], [78, 1, 582], [80, 1, 585], [82, 1, 587], [84, 1, 589], [87, 1, 591], [90, 1, 594], [94, 1, 596], [100, 9, 599]];
  function verseParts(k) {
    const [s, a] = k.split(":").map(Number);
    return { s, a, sname: reading.chapterMap.get(s)?.name_arabic || ({ 1: "الفاتحة", 2: "البقرة" }[s] || `السورة ${ar(s)}`) };
  }
  function juzForPage(p) {
    const i = JUZ_PAGES.findIndex(([a, b]) => p >= a && p <= b);
    return i < 0 ? 1 : i + 1;
  }
  function hizbPositionForPage(p) {
    const page = Math.max(1, Math.min(TOTAL_PAGES, Number(p) || 1));
    let lo = 0, hi = LOCAL_HIZB_QUARTERS.length - 1, best = 0;
    while (lo <= hi) {
      const mid = lo + hi >> 1, startPage2 = Number(LOCAL_HIZB_QUARTERS[mid][2]);
      if (startPage2 <= page) {
        best = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    const [surah, ayah, startPage] = LOCAL_HIZB_QUARTERS[best];
    return {
      index: best,
      rub: best + 1,
      hizb: Math.floor(best / 4) + 1,
      phase: best % 4,
      // 0=start, 1=quarter, 2=half, 3=three-quarters
      surah: Number(surah),
      ayah: Number(ayah),
      startPage: Number(startPage)
    };
  }
  function pageMilestoneLabel(p) {
    const page = Number(p) || 1, labels = [];
    const j = JUZ_PAGES.findIndex(([from]) => from === page);
    if (j >= 0) labels.push(`الجزء ${ar(j + 1)}`);
    const h = hizbPositionForPage(page);
    if (h.startPage === page) {
      if (h.phase === 0) labels.push(`الحزب ${ar(h.hizb)}`);
      else if (h.phase === 2) labels.push(`نصف الحزب ${ar(h.hizb)}`);
    }
    return labels.join("، ");
  }

  // src/reader/reader-dom.mjs
  var track = document.getElementById("track");
  var loading = document.getElementById("loading");
  var menu = document.getElementById("ayahMenu");
  var toast = document.getElementById("toast");
  var notice = document.getElementById("notice");
  var audio = document.getElementById("audio");
  var audioPreload = document.getElementById("audioPreload");
  audio.preload = "auto";
  audioPreload.preload = "auto";
  audioPreload.volume = 0;

  // src/reader/reciters.mjs
  var RECITERS = [
    {
      id: "Ayman_Sowaid_64kbps",
      name: "فضيلة الشيخ أيمن سويد",
      provider: "ayah",
      everyAyahId: "Ayman_Sowaid_64kbps",
      ayahBasmalaPrelude: true
    },
    {
      id: "AbdulRashidSufi_Hafs",
      name: "فضيلة الشيخ عبد الرشيد الصوفي",
      provider: "mp3quran-timed",
      timedNames: ["عبدالرشيد صوفي", "عبد الرشيد صوفي", "عبدالرشيد الصوفي", "عبد الرشيد الصوفي"],
      timedPrefer: ["حفص", "عاصم"],
      timedRequireAny: ["حفص", "عاصم"],
      timedReject: ["السوسي", "الدوري", "شعبة", "خلف", "ورش", "قالون"]
    },
    {
      id: "Hudhaify_128kbps",
      name: "فضيلة الشيخ علي بن عبد الرحمن الحذيفي",
      provider: "ayah",
      everyAyahId: "Hudhaify_128kbps",
      ayahBasmalaPrelude: true
    },
    {
      id: "AliJaber_Hafs",
      name: "فضيلة الشيخ علي جابر",
      provider: "mp3quran-timed",
      timedNames: ["علي جابر"],
      timedPrefer: ["حفص", "عاصم"],
      timedRequireAny: ["حفص", "عاصم"]
    },
    {
      id: "MahmoudAlHamoud_Surah",
      name: "فضيلة الشيخ محمود الحمود — السور كاملة",
      provider: "surah",
      audioBase: "https://media.way2quran.com/mahmoud-fayyad-al-hamoud/hafs-an-asim/"
    },
    {
      id: "Minshawy_Mujawwad_192kbps",
      name: "فضيلة الشيخ محمد صديق المنشاوي — مجود",
      provider: "ayah",
      everyAyahId: "Minshawy_Mujawwad_192kbps",
      ayahBasmalaPrelude: true
    },
    {
      id: "Minshawy_Murattal_128kbps",
      name: "فضيلة الشيخ محمد صديق المنشاوي — مرتل",
      provider: "mp3quran-timed",
      timedNames: ["محمد صديق المنشاوي", "المنشاوي"],
      timedPrefer: ["حفص", "عاصم"],
      timedReject: ["مجود", "معلم"]
    },
    {
      id: "Husary_128kbps",
      name: "فضيلة الشيخ محمود خليل الحصري",
      provider: "mp3quran-timed",
      fatihaEveryAyahId: "Husary_128kbps",
      timedNames: ["محمود خليل الحصري", "محمود خليل الحصری", "الحصري"],
      timedPrefer: ["حفص", "عاصم"],
      timedReject: ["مجود", "معلم", "ورش"]
    },
    {
      id: "MisharyAlafasy_Hafs",
      name: "فضيلة الشيخ مشاري راشد العفاسي",
      provider: "mp3quran-timed",
      timedNames: ["مشاري العفاسي", "مشاري راشد العفاسي"],
      timedPrefer: ["حفص", "عاصم"],
      timedRequireAny: ["حفص", "عاصم"],
      timedReject: ["ورش", "قالون", "شعبة"]
    },
    {
      id: "SaadAlGhamdi_Hafs",
      name: "فضيلة الشيخ سعد الغامدي",
      provider: "mp3quran-timed",
      timedNames: ["سعد الغامدي"],
      timedRequireAny: ["حفص"]
    },
    {
      id: "YasserAlDosari_Hafs",
      name: "فضيلة الشيخ ياسر الدوسري",
      provider: "mp3quran-timed",
      timedNames: ["ياسر الدوسري"],
      timedRequireAny: ["حفص"]
    }
  ].sort((a, b) => a.name.replace(/^فضيلة الشيخ\s+/, "").localeCompare(b.name.replace(/^فضيلة الشيخ\s+/, ""), "ar"));
  var DEFAULT_RECITER_ID = "Husary_128kbps";
  var SURAH_ONLY_HINT = "هذا القارئ متاح للاستماع إلى السور كاملة، دون متابعة أو تحديد الآيات.";
  function isSurahOnly(r = playback.reciter) {
    return r.provider === "surah";
  }
  function wholeSurahAudioUrl(s, r = playback.reciter) {
    if (!isSurahOnly(r) || !r.audioBase) throw new Error("whole-surah provider unavailable");
    return r.audioBase + pad3(Math.max(1, Math.min(114, Number(s) || 1))) + ".mp3";
  }
  function normalizeWholeSurahPlayback() {
    playback.play.current = playback.play.from = playback.play.to = 1;
    playback.play.repeatAyah = playback.play.repeatAyahLeft = playback.play.repeatGroup = playback.play.repeatGroupLeft = playback.play.repeatSurah = playback.play.repeatSurahLeft = 1;
    playback.continuousStopRef = null;
    clearSurahBasmalaPrelude();
  }
  function defaultReciter() {
    return RECITERS.find((r) => r.id === DEFAULT_RECITER_ID) || RECITERS[0];
  }
  function validateReciterConfig() {
    const allowed = /* @__PURE__ */ new Set(["ayah", "mp3quran-timed", "surah"]);
    const ids = /* @__PURE__ */ new Set(), names = /* @__PURE__ */ new Set();
    for (const r of RECITERS) {
      if (!r?.id || !r?.name || !allowed.has(r.provider)) throw new Error("reciter config shape");
      if (ids.has(r.id) || names.has(r.name)) throw new Error("duplicate reciter config");
      ids.add(r.id);
      names.add(r.name);
      if (isSurahOnly(r) && !/^https:\/\//.test(r.audioBase || "")) throw new Error("whole-surah reciter source");
      if (r.provider === "ayah" && !r.everyAyahId) throw new Error("ayah reciter source");
      if (r.fatihaEveryAyahId && r.id !== "Husary_128kbps") throw new Error("unexpected Fatiha ayah override");
      if (r.provider === "mp3quran-timed" && (!Array.isArray(r.timedNames) || !r.timedNames.length)) throw new Error("timed reciter matcher");
    }
    if (!ids.has(DEFAULT_RECITER_ID)) throw new Error("default reciter missing");
  }

  // src/reader/storage.mjs
  var STORAGE_KEYS = Object.freeze({
    qari: "zad:qcf4:qari",
    continuous: "zad:qcf4:continuous",
    meta: "zad:qcf4:meta-v1",
    verseIndex: "zad:qcf4:verse-index-v1",
    indexExcerpts: "zad:qcf4:index-excerpts-v1",
    recentVisits: "zad:qcf4:recent-visits",
    lastPosition: "zad:qcf4:last-position",
    lastSurface: "zad:qcf4:last-surface-v1",
    readerParent: "zad:qcf4:reader-parent-v1",
    pageBookmarks: "zad:qcf4:page-bookmarks",
    ayahBookmarks: "zad:qcf4:ayah-bookmarks",
    searchIndex: "zad:qcf4:search-v1",
    audioOffline: "zad:qcf4:audio-offline-v1",
    legacyBookmarks: "zad:qcf4:bookmarks",
    theme: "zad:qcf4:theme"
  });
  var prerenderWrites = /* @__PURE__ */ new Map();
  if (document.prerendering) {
    document.addEventListener("prerenderingchange", () => {
      for (const [key, { value, before }] of prerenderWrites) {
        try {
          if (localStorage.getItem(key) === before) localStorage.setItem(key, value);
        } catch (_) {
        }
      }
      prerenderWrites.clear();
    }, { once: true });
  }
  function storageWrite(key, value) {
    if (document.prerendering) {
      const queued = prerenderWrites.get(key);
      let before = queued ? queued.before : null;
      if (!queued) try {
        before = localStorage.getItem(key);
      } catch (_) {
      }
      prerenderWrites.set(key, { value, before });
      return true;
    }
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (_) {
      return false;
    }
  }
  function storageRead(key) {
    if (prerenderWrites.has(key)) return prerenderWrites.get(key).value;
    return localStorage.getItem(key);
  }
  function storageGet(key, fallback = null) {
    try {
      const v = storageRead(key);
      return v === null ? fallback : v;
    } catch (_) {
      return fallback;
    }
  }
  function storageSet(key, value) {
    return storageWrite(key, String(value));
  }
  function storageJsonGet(key, fallback = null) {
    try {
      const raw2 = storageRead(key);
      return raw2 === null ? fallback : JSON.parse(raw2);
    } catch (_) {
      return fallback;
    }
  }
  function storageJsonSet(key, value) {
    try {
      return storageWrite(key, JSON.stringify(value));
    } catch (_) {
      return false;
    }
  }

  // src/reader/tayassar.mjs
  var TAYASSUR_MIN_REMAINING = 11;
  var TAYASSUR_KEY = "zad:listen:tayassur-v1";
  var TAYASSUR_NEXT_AT = 0.98;
  var tayassur = null;
  var tayassurRetryIndex = null;
  var tayassurMoveId = 0;
  function tayassurPositions() {
    const out = [];
    for (let s = 1; s <= 114; s++) out.push({ s, a: 1 });
    for (const [s, a] of LOCAL_HIZB_QUARTERS) if (a > 1 && maxAyah(s) - a + 1 >= TAYASSUR_MIN_REMAINING) out.push({ s, a });
    return out;
  }
  function tayassurEnd(p) {
    let end = maxAyah(p.s);
    for (const [s, a] of LOCAL_HIZB_QUARTERS) if (s === p.s && a > p.a && a - 1 < end) end = a - 1;
    return end;
  }
  function tayassurShuffle(list) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  function tayassurActive() {
    if (!tayassur) return false;
    if (playback.continuousStopRef === tayassur.stop && !isSurahOnly()) return true;
    tayassur = null;
    tayassurRetryIndex = null;
    tayassurForget();
    return false;
  }
  function tayassurSave() {
    if (!tayassur || !tayassur.stop) return;
    storageJsonSet(TAYASSUR_KEY, { o: tayassur.order.map((p) => `${p.s}:${p.a}`).join(","), i: tayassur.i, a: Number(playback.play.current) || tayassur.order[tayassur.i].a, q: playback.reciter.id });
  }
  function tayassurForget() {
    try {
      localStorage.removeItem(TAYASSUR_KEY);
    } catch (_) {
    }
  }
  function tayassurRestore() {
    if (tayassur || listenActive()) return false;
    const v = storageJsonGet(TAYASSUR_KEY, null);
    const order = String(v?.o || "").split(",").map((x) => {
      const [s, a2] = x.split(":").map(Number);
      return { s, a: a2 };
    }).filter((p2) => p2.s >= 1 && p2.s <= 114 && p2.a >= 1 && p2.a <= maxAyah(p2.s));
    const i = Number(v?.i), r = RECITERS.find((x) => x.id === v?.q);
    if (order.length < 2 || !Number.isInteger(i) || i < 0 || i >= order.length || !r || isSurahOnly(r)) {
      tayassurForget();
      return false;
    }
    listenQuietReciter(r);
    const p = order[i];
    tayassur = { order, i, stop: { s: p.s, a: tayassurEnd(p) } };
    tayassurRetryIndex = null;
    playback.activeSegment = null;
    playback.activeTimingRows = null;
    const a = Number(v.a) >= p.a && Number(v.a) <= tayassur.stop.a ? Number(v.a) : p.a;
    detachQueue();
    playback.repeatMode = "off";
    playback.continuousMode = true;
    playback.continuousStopRef = tayassur.stop;
    playback.play = { surah: p.s, from: a, to: a, current: a, repeatAyah: 1, repeatAyahLeft: 1, repeatGroup: 1, repeatGroupLeft: 1, repeatSurah: 1, repeatSurahLeft: 1, speed: playback.play.speed || 1 };
    playback.pendingSurahBasmala = a === 1 && p.s !== 1 && p.s !== 9;
    playback.basmalaFallbackTarget = null;
    playback.playbackWanted = false;
    updatePlayer();
    showPlayer(false);
    return true;
  }
  function tayassurSegment() {
    if (!tayassurActive()) return null;
    const p = tayassur.order[tayassur.i];
    return { s: p.s, from: p.a, to: tayassur.stop.a };
  }
  async function tayassurRetryPending() {
    if (tayassurRetryIndex === null || !tayassurActive()) return false;
    await tayassurPlay(tayassurRetryIndex);
    return true;
  }
  function tayassurNext() {
    if (!tayassurActive()) return null;
    return tayassur.order[(tayassur.i + 1) % tayassur.order.length];
  }
  function tayassurAtBoundary() {
    return tayassurActive() && Number(playback.play.surah) === Number(tayassur.stop.s) && Number(playback.play.current) === Number(tayassur.stop.a);
  }
  async function tayassurPlay(i) {
    const n = tayassur.order.length;
    i = (i % n + n) % n;
    const p = tayassur.order[i], move = ++tayassurMoveId;
    tayassurRetryIndex = null;
    if (isTimedProvider() && !timedSourceReady(p.s)) {
      if (!audio.paused) audio.pause();
    }
    if (tayassur.stop && isTimedProvider() && !timedSourceReady(p.s)) {
      try {
        await resolveTimedSource(p.s);
      } catch (_) {
        if (move !== tayassurMoveId || !tayassurActive()) return;
        tayassurRetryIndex = i;
        syncPlay();
        showToast(navigator.onLine ? "تعذّر تحميل المقطع التالي. اضغط تشغيل للمحاولة مجددًا" : "انقطع الاتصال؛ يكمل «ما تيسّر» حين يعود");
        return;
      }
      if (move !== tayassurMoveId || !tayassurActive()) return;
    }
    tayassur.i = i;
    tayassur.stop = { s: p.s, a: tayassurEnd(p) };
    playback.activeSegment = null;
    playback.activeTimingRows = null;
    detachQueue();
    playback.repeatMode = "off";
    playback.continuousMode = true;
    playback.continuousStopRef = tayassur.stop;
    playback.listenPending = null;
    playback.listenSeekAfterLoad = null;
    playback.play = { surah: p.s, from: p.a, to: p.a, current: p.a, repeatAyah: 1, repeatAyahLeft: 1, repeatGroup: 1, repeatGroupLeft: 1, repeatSurah: 1, repeatSurahLeft: 1, speed: playback.play.speed || 1 };
    playback.pendingSurahBasmala = p.a === 1 && p.s !== 1 && p.s !== 9;
    playback.basmalaFallbackTarget = null;
    tayassurSave();
    await playCurrent(false);
  }
  async function tayassurStart() {
    if (!navigator.onLine) {
      showToast("«ما تيسّر» يحتاج اتصالًا بالإنترنت");
      return;
    }
    const pool = RECITERS.filter((r2) => !isSurahOnly(r2));
    const r = pool[Math.floor(Math.random() * pool.length)];
    playback.listenTarget = null;
    setIndexPlaybackBoundary(null);
    listenQuietReciter(r);
    tayassur = { order: tayassurShuffle(tayassurPositions()), i: 0, stop: null };
    await tayassurPlay(0);
  }
  function tayassurStop() {
    if (!tayassur) return;
    const wasActive = playback.continuousStopRef === tayassur.stop;
    tayassur = null;
    tayassurRetryIndex = null;
    tayassurForget();
    if (wasActive) {
      playback.continuousMode = true;
      playback.continuousStopRef = null;
      releaseAudioPreload();
      primeNextEveryAyah();
      primeNextTimedSurah();
    }
  }
  async function tayassurToggle() {
    if (tayassurActive()) {
      tayassurStop();
      showToast("أُطفئ «ما تيسّر»، وتكمل السورة الحالية");
      listenPaint();
      return;
    }
    await tayassurStart();
    showToast(`ما تيسّر من القرآن بصوت ${listenReciterName(playback.reciter)}`);
  }
  function tayassurProgress() {
    const seg = tayassurSegment();
    if (!seg) return null;
    const d = Number(audio.duration), t = Number(audio.currentTime) || 0;
    if (audio.dataset.playMode === "gapless" && Array.isArray(playback.activeTimingRows)) {
      const a = playback.activeTimingRows.find((x) => Number(x.ayah) === seg.from), b = playback.activeTimingRows.find((x) => Number(x.ayah) === seg.to);
      if (a && b) {
        const s0 = Number(a.start_time) / 1e3, s1 = Number(b.end_time) / 1e3, len = Math.max(1e-3, s1 - s0);
        return { f: Math.max(0, Math.min(1, (t - s0) / len)), t: Math.max(0, t - s0), d: len, timed: true };
      }
    }
    const inner = audio.dataset.playMode === "ayah" && Number.isFinite(d) && d > 0 ? Math.min(1, t / d) : 0;
    const count = seg.to - seg.from + 1;
    return { f: Math.max(0, Math.min(1, (Number(playback.play.current) - seg.from + inner) / count)), timed: false };
  }
  function tayassurAyahAt(f) {
    const seg = tayassurSegment();
    if (!seg) return null;
    return Math.min(seg.to, seg.from + Math.floor(Math.max(0, f) * (seg.to - seg.from + 1)));
  }
  async function tayassurSeekTo(f) {
    const seg = tayassurSegment();
    if (!seg) return false;
    if (f >= TAYASSUR_NEXT_AT) {
      await tayassurPlay(tayassur.i + 1);
      return true;
    }
    if (audio.dataset.playMode === "gapless" && Array.isArray(playback.activeTimingRows)) {
      const a = playback.activeTimingRows.find((x) => Number(x.ayah) === seg.from), b = playback.activeTimingRows.find((x) => Number(x.ayah) === seg.to);
      if (a && b) {
        const target = Number(a.start_time) / 1e3 + f * (Number(b.end_time) - Number(a.start_time)) / 1e3, row = timingRowAt(target);
        if (row) {
          playback.activeSegment = { start: Number(row.start_time) / 1e3, end: Number(row.end_time) / 1e3 };
          const n2 = Number(row.ayah);
          if (n2 && n2 !== playback.play.current) {
            playback.play.current = n2;
            playback.play.repeatAyahLeft = playback.play.repeatAyah;
            updatePlayer();
          }
        }
        try {
          audio.currentTime = target;
        } catch (_) {
        }
        return true;
      }
    }
    const n = tayassurAyahAt(f);
    if (n !== playback.play.current) {
      playback.pendingSurahBasmala = false;
      playback.play.current = n;
      playback.play.repeatAyahLeft = playback.play.repeatAyah;
      await playCurrent(false);
    }
    return true;
  }
  function tayassurRefLabel(p) {
    return p.a === 1 ? `سورة ${listenSurahName(p.s)}` : `سورة ${listenSurahName(p.s)} من الآية ${ar(p.a)}`;
  }
  function initTayassar() {
    if (typeof addEventListener === "function" && typeof document !== "undefined") {
      addEventListener("pagehide", () => {
        if (tayassurActive()) tayassurSave();
      });
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden" && tayassurActive()) tayassurSave();
        if (document.visibilityState === "visible") tayassurRetryPending();
      });
      addEventListener("online", () => tayassurRetryPending());
    }
  }

  // src/reader/transport-controls.mjs
  function seqActive() {
    return !playback.queueActive && Array.isArray(playback.seqList) && playback.seqList.includes(Number(playback.play.surah));
  }
  function nextSurahRef() {
    if (playback.repeatMode === "one") return { s: playback.play.surah, a: 1 };
    if (seqActive()) {
      const L = playback.seqList, i = L.indexOf(Number(playback.play.surah));
      if (i + 1 < L.length) return { s: L[i + 1], a: 1 };
      return playback.repeatMode === "all" ? { s: L[0], a: 1 } : null;
    }
    if (playback.queueActive) {
      const next = playback.queueIndex + 1;
      if (next < playback.playbackQueue.length) return { s: playback.playbackQueue[next].s, a: 1 };
      return playback.repeatMode === "all" && playback.playbackQueue.length ? { s: playback.playbackQueue[0].s, a: 1 } : null;
    }
    return playback.play.surah < 114 ? { s: playback.play.surah + 1, a: 1 } : playback.repeatMode === "all" ? { s: 1, a: 1 } : null;
  }
  function atSurahEnd() {
    return isSurahOnly() ? audio.ended : Number(playback.play.current) >= Number(maxAyah(playback.play.surah));
  }
  function detachQueue() {
    playback.queueActive = false;
    playback.queueIndex = -1;
    if (playback.repeatMode === "all") playback.repeatMode = "off";
  }
  function stopAtTimerBoundary() {
    if (playback.sleepAfterSurah && atSurahEnd()) {
      clearSleepTimer();
      playback.playbackRequestId++;
      playback.playbackWanted = false;
      audio.pause();
      syncPlay();
      completeAudioProgress();
      showToast("توقف الاستماع بعد نهاية السورة");
      return true;
    }
    return checkSleepTimer();
  }
  async function finishWholeSurah() {
    if (checkSleepTimer()) return;
    if (playback.sleepAfterSurah) {
      clearSleepTimer();
      playback.playbackRequestId++;
      playback.playbackWanted = false;
      audio.pause();
      syncPlay();
      completeAudioProgress();
      showToast("توقف الاستماع بعد نهاية السورة");
      return;
    }
    const next = playback.continuousMode ? nextSurahRef() : null;
    if (next) {
      if (playback.queueActive && playback.repeatMode !== "one") playback.queueIndex = (playback.queueIndex + 1) % playback.playbackQueue.length;
      playback.play.surah = next.s;
      await playCurrent(false);
      return;
    }
    playback.playbackWanted = false;
    audio.pause();
    syncPlay();
    completeAudioProgress();
  }
  async function finishCurrentAyah() {
    if (stopAtTimerBoundary()) return;
    if (playbackHooks.afterAyah && !await playbackHooks.afterAyah()) return;
    if (playback.continuousMode && atSurahEnd() && playback.repeatMode === "one") {
      playback.play.current = playback.play.from = playback.play.to = 1;
      playback.pendingSurahBasmala = playback.play.surah !== 1 && playback.play.surah !== 9;
      await playCurrent(false);
      return;
    }
    if (playback.play.repeatAyahLeft > 1) {
      playback.play.repeatAyahLeft--;
      await playCurrent(false);
      return;
    }
    playback.play.repeatAyahLeft = playback.play.repeatAyah;
    if (playback.play.current < playback.play.to) {
      playback.play.current++;
      await playCurrent(false);
      return;
    }
    if (playback.play.repeatGroupLeft > 1) {
      playback.play.repeatGroupLeft--;
      playback.play.current = playback.play.from;
      await playCurrent(false);
      return;
    }
    if (playback.continuousMode) {
      if (playback.play.current >= maxAyah(playback.play.surah) && (playback.play.repeatSurah || 1) > 1 && (playback.play.repeatSurahLeft || 1) > 1) {
        playback.play.repeatSurahLeft--;
        playback.play.from = 1;
        playback.play.to = 1;
        playback.play.current = 1;
        playback.play.repeatAyahLeft = 1;
        playback.play.repeatGroupLeft = 1;
        playback.pendingSurahBasmala = playback.play.surah !== 1 && playback.play.surah !== 9;
        await playCurrent(false);
        return;
      }
      if (playback.continuousStopRef && playback.play.surah === playback.continuousStopRef.s && playback.play.current === playback.continuousStopRef.a) {
        if (tayassurActive()) {
          await tayassurPlay(tayassur.i + 1);
          return;
        }
        playback.continuousStopRef = null;
        playback.playbackWanted = false;
        audio.pause();
        syncPlay();
        completeAudioProgress();
        return;
      }
      const previousSurah = playback.play.surah, n = atSurahEnd() ? nextSurahRef() : nextAyahRef(playback.play.surah, playback.play.current);
      if (atSurahEnd() && n && playback.queueActive && playback.repeatMode !== "one") playback.queueIndex = (playback.queueIndex + 1) % playback.playbackQueue.length;
      if (n) {
        if (n.s !== previousSurah) playback.play.repeatSurahLeft = playback.play.repeatSurah || 1;
        const changedSurah = n.s !== playback.play.surah;
        playback.play.surah = n.s;
        playback.play.current = n.a;
        if (changedSurah) {
          playback.play.from = n.a;
          playback.play.to = n.a;
          playback.pendingSurahBasmala = n.a === 1 && n.s !== 1 && n.s !== 9;
        } else {
          playback.pendingSurahBasmala = false;
        }
        playback.play.repeatAyahLeft = playback.play.repeatAyah;
        playback.play.repeatGroupLeft = 1;
        await playCurrent(false);
        return;
      }
    }
    playback.playbackWanted = false;
    audio.pause();
    syncPlay();
    completeAudioProgress();
    playbackHooks.rangeEnd?.();
  }
  function reconcileTimedPosition(ended = false) {
    if (audio.dataset.playMode !== "gapless" || !playback.activeTimingRows || !playback.continuousMode || playback.play.repeatAyah > 1 || playback.play.repeatGroup > 1) return;
    let row = ended ? playback.activeTimingRows[playback.activeTimingRows.length - 1] : timingRowAt(audio.currentTime);
    if (playback.continuousStopRef && playback.continuousStopRef.s === playback.play.surah && Number(row?.ayah) > playback.continuousStopRef.a) row = playback.activeTimingRows.find((x) => Number(x.ayah) === playback.continuousStopRef.a);
    if (!row || Number(row.ayah) === playback.play.current) return;
    playback.play.current = Number(row.ayah);
    playback.activeSegment = { start: Number(row.start_time) / 1e3, end: Number(row.end_time) / 1e3 };
    updatePlayer();
    syncPlaybackSelectionInBackground(++playback.playbackRequestId);
  }
  var progressSeek = document.getElementById("progressSeek");
  async function playRange({ reciter, surah, start, to, each = 1, group = 1, speed = playback.play.speed || 1 }) {
    playback.reciter = reciter || defaultReciter();
    playback.playbackRequestId++;
    audio.pause();
    playback.activeSegment = null;
    playback.activeTimingRows = null;
    releaseAudioPreload();
    playback.basmalaFallbackTarget = null;
    delete audio.dataset.source;
    delete audio.dataset.playMode;
    audio.removeAttribute("src");
    audio.load();
    storageJsonSet(STORAGE_KEYS.qari, playback.reciter);
    detachQueue();
    playback.repeatMode = "off";
    playback.pendingSurahBasmala = start.basmala;
    playback.continuousStopRef = null;
    playback.play = { surah, from: start.ayah, to, current: start.ayah, repeatAyah: each, repeatAyahLeft: each, repeatGroup: group, repeatGroupLeft: group, repeatSurah: 1, repeatSurahLeft: 1, speed };
    await playCurrent(true);
  }
  function opts(max, sel) {
    let s = "";
    for (let i = 1; i <= max; i++) s += `<option value="${i}" ${i === sel ? "selected" : ""}>${ar(i)}</option>`;
    return s;
  }
  var BASMALA_AUDIO_LABEL = "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ";
  function audioAyahOptions(surah, selected = 1) {
    const s = Math.max(1, Math.min(114, Number(surah) || 1)), max = maxAyah(s);
    let out = "";
    if (s === 1) {
      for (let i = 1; i <= max; i++) out += `<option value="${i}" ${Number(selected) === i ? "selected" : ""}>${ar(i)}</option>`;
      return out;
    }
    if (s !== 9) out += `<option value="basmala" ${selected === "basmala" ? "selected" : ""}>${BASMALA_AUDIO_LABEL}</option>`;
    for (let i = 1; i <= max; i++) out += `<option value="${i}" ${Number(selected) === i ? "selected" : ""}>${ar(i)}</option>`;
    return out;
  }
  function audioStartSelection(surah, value) {
    const s = Math.max(1, Math.min(114, Number(surah) || 1));
    if (value === "basmala" && s !== 1 && s !== 9) return { ayah: 1, basmala: true };
    return { ayah: Math.max(1, Number(value) || 1), basmala: false };
  }
  function playerSurahOptions(selected) {
    return [...reading.chapterMap.values()].sort((a, b) => Number(a.id) - Number(b.id)).map((c) => `<option value="${Number(c.id)}" ${Number(c.id) === Number(selected) ? "selected" : ""}>${ar(Number(c.id))} - ${escapeHtml(c.name_arabic || "")}</option>`).join("");
  }
  function clearSleepTimer() {
    clearInterval(playback.sleepTimerId);
    playback.sleepTimerId = null;
    playback.sleepDeadline = 0;
    playback.sleepAfterSurah = false;
    const l = document.getElementById("timerLabel");
    if (l) l.textContent = "—";
  }
  function checkSleepTimer() {
    if (!playback.sleepDeadline || Date.now() < playback.sleepDeadline) return false;
    clearSleepTimer();
    playback.playbackWanted = false;
    playback.playbackRequestId++;
    clearTimeout(playback.audioRetryTimer);
    playback.audioRetryTimer = null;
    audio.pause();
    syncPlay();
    showToast("توقف الاستماع بانتهاء المؤقت");
    return true;
  }
  function setSleepTimer(seconds) {
    clearSleepTimer();
    if (!seconds) return;
    playback.sleepDeadline = Date.now() + seconds * 1e3;
    const tick = () => {
      if (!checkSleepTimer()) document.getElementById("timerLabel").textContent = formatAudioTime(Math.ceil((playback.sleepDeadline - Date.now()) / 1e3));
    };
    tick();
    playback.sleepTimerId = setInterval(tick, 1e3);
  }
  var timerHapticStamp = -Infinity;
  function timerHaptic(duration = 8) {
    try {
      if (typeof navigator.vibrate !== "function" || document.hidden) return;
      if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const now = performance.now();
      if (duration < 16 && now - timerHapticStamp < 65) return;
      timerHapticStamp = now;
      navigator.vibrate(duration);
    } catch (_) {
    }
  }
  function initTransportControls() {
    audio.ontimeupdate = () => {
      if (checkSleepTimer()) return;
      reconcileTimedPosition();
      if (!playback.progressSeeking) paintAudioProgress();
      updateMediaSessionPosition();
      if (playback.activeSegment) {
        if (isFinalQuranAyah()) return;
        if (playback.continuousMode && Number(playback.play.current) >= Number(maxAyah(playback.play.surah))) return;
        if (!playback.segmentAdvancing && !audio.paused && audio.currentTime >= playback.activeSegment.end) {
          playback.segmentAdvancing = true;
          if (advanceTimedSegmentWithoutPause()) {
            playback.segmentAdvancing = false;
          } else {
            if (!tayassurAtBoundary()) audio.pause();
            Promise.resolve(finishCurrentAyah()).finally(() => {
              playback.segmentAdvancing = false;
            });
          }
        }
      }
    };
    progressSeek.addEventListener("pointerdown", () => {
      playback.progressSeeking = true;
    });
    progressSeek.addEventListener("input", (e) => {
      playback.progressSeeking = true;
      paintAudioProgress(Number(e.target.value) / 1e3);
    });
    progressSeek.addEventListener("change", (e) => {
      seekAudioProgress(e.target.value);
      playback.progressSeeking = false;
      paintAudioProgress();
    });
    progressSeek.addEventListener("pointercancel", () => {
      playback.progressSeeking = false;
      paintAudioProgress();
    });
    audio.addEventListener("loadedmetadata", () => paintAudioProgress());
    audio.addEventListener("durationchange", () => {
      paintAudioProgress();
      updateMediaSessionPosition(true);
    });
    audio.onplay = () => {
      if (!checkSleepTimer()) syncPlay();
    };
    audio.addEventListener("playing", () => {
      playback.lastPlayingAt = Date.now();
    });
    audio.onpause = syncPlay;
    audio.addEventListener("error", () => {
      if ((audio.error?.code === 2 || audio.error?.code === 3) && document.body.classList.contains("player-on")) handleAudioFailure(new Error("audio network"), playback.playbackRequestId);
    });
    installMediaSession();
    audio.onended = async () => {
      if (audio.dataset.playMode === "basmala") {
        const target = playback.basmalaFallbackTarget;
        clearSurahBasmalaPrelude();
        if (target && target.s === playback.play.surah && target.a === playback.play.current) {
          delete audio.dataset.source;
          delete audio.dataset.playMode;
          await playCurrent(false);
        }
        return;
      }
      if (playback.segmentAdvancing) return;
      if (audio.dataset.playMode === "surah") {
        playback.segmentAdvancing = true;
        try {
          await finishWholeSurah();
        } finally {
          playback.segmentAdvancing = false;
        }
        return;
      }
      if (audio.dataset.playMode === "ayah" && playback.riwayaRest.length) {
        const src = playback.riwayaRest.shift();
        audio.dataset.source = src;
        audio.src = src;
        audio.playbackRate = playback.play.speed;
        try {
          await audio.play();
        } catch (e) {
          handleAudioFailure(e, playback.playbackRequestId);
        }
        return;
      }
      reconcileTimedPosition(true);
      playback.segmentAdvancing = true;
      try {
        await finishCurrentAyah();
      } finally {
        playback.segmentAdvancing = false;
      }
    };
    document.getElementById("audioJump").onclick = () => {
      const initialS = Number(playback.play.surah) || 1, initialA = Number(playback.play.current) || 1;
      const b = sheet("الانتقال إلى", `<div class="settings">
      <div class="field"><label>السورة</label><select id="jumpSurah">${playerSurahOptions(initialS)}</select></div>
      <div class="field" ${isSurahOnly() ? "hidden" : ""}><label>الآية</label><select id="jumpAyah" ${isSurahOnly() ? "disabled" : ""}>${audioAyahOptions(initialS, initialA)}</select></div>
      ${isSurahOnly() ? `<p class="player-hint">${SURAH_ONLY_HINT}</p>` : ""}
      <button type="button" class="apply" id="applyAudioJump">تشغيل</button>
    </div>`);
      b.classList.add("player-backdrop");
      const ss = b.querySelector("#jumpSurah"), aa = b.querySelector("#jumpAyah");
      ss.onchange = () => {
        const s = Number(ss.value) || 1;
        aa.innerHTML = audioAyahOptions(s, s === 1 || s === 9 ? 1 : "basmala");
      };
      b.querySelector("#applyAudioJump").onclick = async () => {
        const s = Number(ss.value) || 1, start = isSurahOnly() ? { ayah: 1, basmala: false } : audioStartSelection(s, aa.value), a = start.ayah;
        detachQueue();
        playback.pendingSurahBasmala = start.basmala;
        playback.basmalaFallbackTarget = null;
        playback.play.surah = s;
        playback.play.from = a;
        playback.play.to = a;
        playback.play.current = a;
        playback.continuousStopRef = null;
        playback.play.repeatAyahLeft = playback.play.repeatAyah;
        playback.play.repeatGroup = 1;
        playback.play.repeatGroupLeft = 1;
        playback.play.repeatSurah = 1;
        playback.play.repeatSurahLeft = 1;
        b.remove();
        await playCurrent(true);
      };
    };
    document.getElementById("audioSettings").onclick = () => {
      const s = reading.selectedKey ? verseParts(reading.selectedKey).s : playback.play.surah, max = maxAyah(s);
      const b = sheet("إعدادات الاستماع", `<div class="settings">
      <div class="field"><label>القارئ</label><select id="qari">${RECITERS.map((r) => `<option value="${escapeHtml(r.id)}" ${r.id === playback.reciter.id ? "selected" : ""}>${escapeHtml(r.name)}</option>`).join("")}</select></div>
      <p class="player-hint" id="surahOnlySettingsHint" hidden>${SURAH_ONLY_HINT}</p>
      <div class="grid2 audio-verse-settings"><div class="field"><label>من الآية</label><select id="from">${audioAyahOptions(s, playback.pendingSurahBasmala ? "basmala" : playback.play.from)}</select></div><div class="field"><label>إلى الآية</label><select id="to">${opts(max, playback.play.to)}</select></div></div>
      <div class="grid2 audio-verse-settings"><div class="field"><label>تكرار المجموعة</label><select id="grp"><option>1</option><option>2</option><option>3</option><option>5</option><option>10</option></select></div><div class="field"><label>تكرار كل آية</label><select id="each"><option>1</option><option>2</option><option>3</option><option>5</option><option>10</option></select></div></div>
      <div class="field"><label>السرعة</label><select id="speed"><option value=".75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></div>
      <button type="button" class="apply" id="applyAudio">تطبيق وتشغيل</button></div>`);
      b.classList.add("player-backdrop");
      function syncSettingsCapabilities() {
        const chosen = RECITERS.find((r) => r.id === b.querySelector("#qari").value) || defaultReciter(), whole = isSurahOnly(chosen);
        b.querySelector("#surahOnlySettingsHint").hidden = !whole;
        b.querySelectorAll(".audio-verse-settings").forEach((el3) => {
          el3.hidden = whole;
          el3.querySelectorAll("select").forEach((input) => input.disabled = whole);
        });
      }
      b.querySelector("#qari").onchange = syncSettingsCapabilities;
      syncSettingsCapabilities();
      b.querySelector("#grp").value = String(playback.play.repeatGroup);
      b.querySelector("#each").value = String(playback.play.repeatAyah);
      b.querySelector("#speed").value = String(playback.play.speed);
      b.querySelector("#applyAudio").onclick = async () => {
        const reciter = RECITERS.find((r) => r.id === b.querySelector("#qari").value) || defaultReciter(), whole = isSurahOnly(reciter);
        const start = whole ? { ayah: 1, basmala: false } : audioStartSelection(s, b.querySelector("#from").value), t = whole ? 1 : +b.querySelector("#to").value;
        if (t < start.ayah) {
          showToast("اختر نهاية بعد البداية");
          return;
        }
        b.remove();
        await playRange({ reciter, surah: s, start, to: t, each: +b.querySelector("#each").value, group: +b.querySelector("#grp").value, speed: +b.querySelector("#speed").value });
      };
    };
    document.addEventListener("visibilitychange", () => {
      checkSleepTimer();
      if (!document.hidden) updateReciterMarquee();
    });
    document.getElementById("sleepTimer").onclick = () => {
      const remaining = playback.sleepDeadline ? Math.max(0, Math.ceil((playback.sleepDeadline - Date.now()) / 1e3)) : 1800;
      const values2 = [Math.floor(remaining / 3600), Math.floor(remaining % 3600 / 60), remaining % 60];
      const units = [{ name: "ساعة", max: 23 }, { name: "دقيقة", max: 59 }, { name: "ثانية", max: 59 }];
      const b = sheet("مؤقت إيقاف التلاوة", `<div class="settings">
      <p class="player-hint">مرّر الأرقام لاختيار المدة، أو أوقف التلاوة بعد نهاية السورة الحالية.</p>
      <div class="timer-digits">
        ${units.map((unit, i) => `<div class="timer-column">
          <div class="timer-column-title" id="timerUnit${i}">${unit.name}</div>
          <button type="button" class="timer-nudge" data-nudge="${i}" data-step="-1" aria-label="إنقاص ${unit.name}">⌃</button>
          <div class="timer-wheel-wrap"><div class="timer-wheel" data-unit="${i}" role="listbox" tabindex="0" aria-labelledby="timerUnit${i}">
            ${Array.from({ length: unit.max + 1 }, (_, v) => `<button type="button" class="timer-value" role="option" tabindex="-1" data-value="${v}" id="timerOption${i}_${v}" aria-selected="${v === values2[i]}">${ar(String(v).padStart(2, "0"))}</button>`).join("")}
          </div></div>
          <button type="button" class="timer-nudge" data-nudge="${i}" data-step="1" aria-label="زيادة ${unit.name}">⌄</button>
        </div>`).join("")}
      </div>
      <div class="timer-presets">${[5, 15, 30, 60].map((m) => `<button type="button" data-min="${m}">${ar(m)} د</button>`).join("")}</div>
      <button type="button" class="apply" id="startSleep">بدء المؤقت</button>
      <div class="queue-toolbar"><button type="button" id="endSurahTimer">بعد نهاية السورة</button><button type="button" id="cancelSleep">إلغاء المؤقت</button></div>
    </div>`);
      b.classList.add("player-backdrop");
      const wheels = [...b.querySelectorAll(".timer-wheel")];
      function mark(i, v, feedback = false) {
        const previous = values2[i];
        values2[i] = Math.max(0, Math.min(units[i].max, v));
        if (feedback && values2[i] !== previous) timerHaptic();
        wheels[i].querySelectorAll("[role=option]").forEach((option) => option.setAttribute("aria-selected", String(Number(option.dataset.value) === values2[i])));
        wheels[i].setAttribute("aria-activedescendant", `timerOption${i}_${values2[i]}`);
      }
      function choose(i, v, smooth = false, feedback = true) {
        mark(i, v, feedback);
        wheels[i].scrollTo({ top: values2[i] * 44, behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant" });
      }
      wheels.forEach((wheel, i) => {
        wheel.addEventListener("scroll", () => mark(i, Math.round(wheel.scrollTop / 44), true), { passive: true });
        wheel.onclick = (e) => {
          const option = e.target.closest("[data-value]");
          if (option) choose(i, Number(option.dataset.value), true);
        };
        wheel.onkeydown = (e) => {
          const shifts = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 };
          if (e.key in shifts) {
            e.preventDefault();
            choose(i, values2[i] + shifts[e.key]);
          } else if (e.key === "Home" || e.key === "End") {
            e.preventDefault();
            choose(i, e.key === "Home" ? 0 : units[i].max);
          }
        };
        choose(i, values2[i], false, false);
      });
      b.querySelectorAll("[data-nudge]").forEach((button) => button.onclick = () => {
        const i = Number(button.dataset.nudge);
        choose(i, values2[i] + Number(button.dataset.step));
      });
      b.querySelectorAll("[data-min]").forEach((button) => button.onclick = () => {
        const seconds = Number(button.dataset.min) * 60;
        choose(0, Math.floor(seconds / 3600), false, false);
        choose(1, seconds % 3600 / 60, false, false);
        choose(2, 0, false, false);
        timerHaptic();
      });
      b.querySelector("#startSleep").onclick = () => {
        wheels.forEach((wheel, i) => choose(i, Math.round(wheel.scrollTop / 44), false, false));
        const seconds = values2[0] * 3600 + values2[1] * 60 + values2[2];
        if (!seconds) {
          showToast("اختر مدة أكبر من صفر");
          return;
        }
        setSleepTimer(seconds);
        timerHaptic(18);
        b.remove();
      };
      b.querySelector("#endSurahTimer").onclick = () => {
        clearSleepTimer();
        playback.sleepAfterSurah = true;
        playback.continuousMode = true;
        playback.continuousStopRef = null;
        storageSet(STORAGE_KEYS.continuous, "1");
        updatePlayer();
        document.getElementById("timerLabel").textContent = "نهاية";
        timerHaptic(18);
        b.remove();
      };
      b.querySelector("#cancelSleep").onclick = () => {
        clearSleepTimer();
        b.remove();
      };
    };
  }

  // src/reader/playlist.mjs
  function syncQueueControls() {
    const button = document.getElementById("queueBtn"), toggle = document.getElementById("queueToggle");
    button.classList.toggle("active", playback.queueActive);
    button.title = playback.queueActive ? "قائمة التشغيل مفعّلة" : "قائمة التشغيل غير مفعّلة";
    button.setAttribute("aria-label", `فتح قائمة التشغيل — ${playback.queueActive ? "مفعّلة" : "غير مفعّلة"}`);
    toggle.setAttribute("aria-checked", String(playback.queueActive));
    toggle.disabled = !playback.playbackQueue.length;
    toggle.title = !playback.playbackQueue.length ? "أضف سوراً إلى القائمة لتفعيلها" : playback.queueActive ? "إيقاف التشغيل من القائمة" : "تفعيل التشغيل من القائمة";
    const enabled = document.getElementById("queueEnabled"), hint = document.getElementById("queueSourceHint");
    if (enabled) {
      enabled.checked = playback.queueActive;
      enabled.disabled = !playback.playbackQueue.length;
    }
    if (hint) hint.textContent = !playback.playbackQueue.length ? "أضف سوراً لتفعيل التشغيل من القائمة." : playback.queueActive ? "يتابع المشغّل حسب ترتيب قائمتك بعد السورة الحالية." : "المتابعة حسب ترتيب المصحف، وتبقى قائمتك محفوظة.";
  }
  function setQueuePlayback(enabled) {
    if (enabled && !playback.playbackQueue.length) return false;
    if (enabled) {
      if (!playback.queueActive) playback.queueIndex = playback.playbackQueue.findIndex((item) => item.s === playback.play.surah);
      playback.queueActive = true;
      playback.play.repeatAyah = playback.play.repeatAyahLeft = playback.play.repeatGroup = playback.play.repeatGroupLeft = playback.play.repeatSurah = playback.play.repeatSurahLeft = 1;
    } else {
      playback.queueActive = false;
      playback.queueIndex = -1;
    }
    playback.continuousMode = true;
    playback.continuousStopRef = null;
    storageSet(STORAGE_KEYS.continuous, "1");
    updatePlayer();
    releaseAudioPreload();
    primeNextEveryAyah();
    primeNextTimedSurah();
    return true;
  }
  function savePlaybackQueue() {
    storageJsonSet("zad:player:queue:v1", { items: playback.playbackQueue });
    updatePlayer();
  }
  async function playQueueEntry(index) {
    if (!playback.playbackQueue[index]) return;
    playback.seqList = null;
    playback.queueActive = true;
    playback.queueIndex = index;
    playback.continuousMode = true;
    playback.continuousStopRef = null;
    storageSet(STORAGE_KEYS.continuous, "1");
    const s = playback.playbackQueue[index].s;
    playback.play = { surah: s, from: 1, to: 1, current: 1, repeatAyah: 1, repeatAyahLeft: 1, repeatGroup: 1, repeatGroupLeft: 1, repeatSurah: 1, repeatSurahLeft: 1, speed: playback.play.speed || 1 };
    playback.pendingSurahBasmala = s !== 1 && s !== 9;
    playback.basmalaFallbackTarget = null;
    await playCurrent(true);
  }
  function reorderQueue(from, to) {
    if (from < 0 || to < 0 || from >= playback.playbackQueue.length || to >= playback.playbackQueue.length || from === to) return;
    const current3 = playback.queueActive ? playback.playbackQueue[playback.queueIndex]?.id : null;
    playback.playbackQueue.splice(to, 0, playback.playbackQueue.splice(from, 1)[0]);
    if (current3) playback.queueIndex = playback.playbackQueue.findIndex((x) => x.id === current3);
    savePlaybackQueue();
  }

  // src/reader/playlist-ui.mjs
  function openPlaybackQueue() {
    const b = sheet("قائمة التشغيل", `<div class="settings">
    <div class="queue-source">
      <label class="queue-source-label" for="queueEnabled"><span>التشغيل من القائمة</span><input type="checkbox" role="switch" id="queueEnabled" aria-describedby="queueSourceHint"><span class="queue-switch" aria-hidden="true"></span></label>
      <p id="queueSourceHint" class="player-hint"></p>
    </div>
    <p class="player-hint">رتّب السور بالسحب أو بالأسهم. تُشغَّل جميع السور بصوت القارئ المختار، وتُحفظ القائمة على هذا الجهاز.</p>
    <div class="field"><label for="queueSurah">إضافة سورة</label><select id="queueSurah">${playerSurahOptions(playback.play.surah)}</select></div>
    <div class="queue-toolbar"><button type="button" id="queueNext">تشغيل تالياً</button><button type="button" id="queueAppend">إضافة إلى النهاية</button></div>
    <div id="queueStatus" class="player-hint" role="status" aria-live="polite"></div>
    <ol class="queue-list" id="queueList"></ol>
    <div class="queue-toolbar"><button type="button" id="queueStart">تشغيل القائمة</button><button type="button" id="queueClear">مسح القائمة</button></div>
  </div>`);
    b.classList.add("player-backdrop");
    const list = b.querySelector("#queueList");
    function render5() {
      syncQueueControls();
      list.innerHTML = playback.playbackQueue.length ? playback.playbackQueue.map((item, i) => `<li class="queue-row ${playback.queueActive && i === playback.queueIndex ? "current" : ""}" data-index="${i}">
      <button type="button" class="queue-handle" aria-label="اسحب لترتيب سورة ${escapeHtml(verseParts(item.s + ":1").sname)}">⠿</button>
      <button type="button" class="queue-track" data-play="${i}">${ar(i + 1)} - ${escapeHtml(verseParts(item.s + ":1").sname)}<small>${playback.queueActive && i === playback.queueIndex ? "قيد التشغيل" : "تشغيل السورة"}</small></button>
      <span class="queue-actions"><button type="button" data-up="${i}" aria-label="نقل إلى الأعلى" ${i === 0 ? "disabled" : ""}>↑</button><button type="button" data-down="${i}" aria-label="نقل إلى الأسفل" ${i === playback.playbackQueue.length - 1 ? "disabled" : ""}>↓</button><button type="button" data-remove="${i}" aria-label="حذف السورة">×</button></span></li>`).join("") : "<p class='queue-empty'>القائمة فارغة. أضف السور التي ترغب في سماعها.</p>";
      b.querySelector("#queueStart").disabled = !playback.playbackQueue.length;
      list.querySelectorAll(".queue-handle").forEach((handle) => {
        handle.onpointerdown = (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          const row = handle.closest("[data-index]"), from = Number(row.dataset.index);
          let target = from;
          handle.setPointerCapture(e.pointerId);
          row.classList.add("dragging");
          handle.onpointermove = (ev) => {
            const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest("#queueList [data-index]");
            if (hit) target = Number(hit.dataset.index);
          };
          handle.onpointerup = () => {
            handle.onpointermove = null;
            handle.onpointerup = null;
            reorderQueue(from, target);
            render5();
            b.querySelector("#queueStatus").textContent = "تم ترتيب القائمة";
          };
          handle.onpointercancel = () => {
            row.classList.remove("dragging");
            handle.onpointermove = null;
            handle.onpointerup = null;
          };
        };
      });
    }
    list.onclick = async (e) => {
      const button = e.target.closest("button");
      if (!button) return;
      if (button.hasAttribute("data-play")) {
        const i = Number(button.dataset.play);
        b.remove();
        await playQueueEntry(i);
        return;
      }
      if (button.hasAttribute("data-up")) reorderQueue(Number(button.dataset.up), Number(button.dataset.up) - 1);
      if (button.hasAttribute("data-down")) reorderQueue(Number(button.dataset.down), Number(button.dataset.down) + 1);
      if (button.hasAttribute("data-remove")) {
        const i = Number(button.dataset.remove);
        if (playback.queueActive && i === playback.queueIndex) detachQueue();
        else if (playback.queueActive && i < playback.queueIndex) playback.queueIndex--;
        playback.playbackQueue.splice(i, 1);
        savePlaybackQueue();
      }
      render5();
    };
    function add(next) {
      if (playback.playbackQueue.length >= 300) {
        showToast("القائمة ممتلئة");
        return;
      }
      if (next && !playback.queueActive && document.body.classList.contains("player-on")) {
        playback.playbackQueue.unshift({ id: typeof crypto.randomUUID === "function" ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2), s: playback.play.surah });
        playback.queueIndex = 0;
        playback.queueActive = true;
        playback.continuousMode = true;
        playback.continuousStopRef = null;
        storageSet(STORAGE_KEYS.continuous, "1");
      }
      const item = { id: typeof crypto.randomUUID === "function" ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2), s: Number(b.querySelector("#queueSurah").value) };
      playback.playbackQueue.splice(next && playback.queueActive ? playback.queueIndex + 1 : playback.playbackQueue.length, 0, item);
      savePlaybackQueue();
      render5();
      primeNextEveryAyah();
      primeNextTimedSurah();
      b.querySelector("#queueStatus").textContent = next ? "أُضيفت السورة للتشغيل تالياً" : "أُضيفت السورة إلى نهاية القائمة";
    }
    b.querySelector("#queueEnabled").onchange = (e) => {
      setQueuePlayback(e.target.checked);
      render5();
      b.querySelector("#queueStatus").textContent = playback.queueActive ? "فُعّل التشغيل من القائمة دون تغيير السورة الحالية" : "أُوقف التشغيل من القائمة. قائمتك محفوظة";
    };
    b.querySelector("#queueNext").onclick = () => add(true);
    b.querySelector("#queueAppend").onclick = () => add(false);
    b.querySelector("#queueStart").onclick = async () => {
      b.remove();
      await playQueueEntry(0);
    };
    b.querySelector("#queueClear").onclick = () => {
      playback.playbackQueue = [];
      detachQueue();
      savePlaybackQueue();
      render5();
      b.querySelector("#queueStatus").textContent = "مُسحت القائمة";
    };
    render5();
  }
  function initPlaylistUi() {
    document.getElementById("queueBtn").onclick = openPlaybackQueue;
    document.getElementById("queueToggle").onclick = () => {
      if (setQueuePlayback(!playback.queueActive)) showToast(playback.queueActive ? "فُعّل التشغيل من القائمة" : "المتابعة حسب ترتيب المصحف. قائمتك محفوظة");
    };
    populateReciters();
    syncReciterCapabilities();
  }

  // src/reader/listen.mjs
  var LISTEN_LAST_KEY = "zad:listen:last-v1";
  var LISTEN_FAVS_KEY = "zad:listen:favorites-v1";
  var LISTEN_DL_ORDER_KEY = "zad:listen:downloaded-order-v1";
  var LISTEN_PICKS = [18, 67, 36, 56, 55];
  var ARC_LEN = 301.6;
  var LISTEN_ICONS = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="3.6" height="14" rx="1.2"/><rect x="13.9" y="5" width="3.6" height="14" rx="1.2"/></svg>',
    prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5v14M9 6l9 6-9 6Z"/></svg>',
    next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 5v14M15 6l-9 6 9 6Z"/></svg>',
    repeat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/></svg>',
    more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>',
    read: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v15M3 4c4-1 6 0 9 2 3-2 5-3 9-2v15c-4-1-6 0-9 2-3-2-5-3-9-2Z"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7"/></svg>',
    heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.2s-7.5-4.4-9.1-9.3C1.8 7.4 4 4.3 7.3 4.3c2 0 3.5 1.1 4.7 2.8 1.2-1.7 2.7-2.8 4.7-2.8 3.3 0 5.5 3.1 4.4 6.6-1.6 4.9-9.1 9.3-9.1 9.3Z"/></svg>',
    tayassur: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h3.5c2 0 3.2 1 4.3 2.6l2.4 4.8c1.1 1.6 2.3 2.6 4.3 2.6H21M3 17h3.5c1.6 0 2.7-.6 3.6-1.7M14 8.7c.9-1.1 2-1.7 3.5-1.7H21M18 4l3 3-3 3M18 14l3 3-3 3"/></svg>',
    headphones: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.6" height="6.6" rx="2"/><rect x="16.4" y="14" width="4.6" height="6.6" rx="2"/></svg>'
  };
  var listenReturnUrl = null;
  var listenPanel = null;
  var listenTab = "s";
  var listenObserver = null;
  var listenDrag = null;
  var listenLastSaved = "";
  function listenIsOpen() {
    return !!listenPanel?.isConnected;
  }
  function listenSurahName(s) {
    return reading.chapterMap.get(Number(s))?.name_arabic || ar(s);
  }
  function listenActive() {
    return document.body.classList.contains("player-on");
  }
  function listenLast() {
    const v = storageJsonGet(LISTEN_LAST_KEY, null);
    if (!v || !(v.s >= 1 && v.s <= 114)) return null;
    return { s: Number(v.s), a: Math.max(1, Number(v.a) || 1), q: String(v.q || "") };
  }
  function listenRemember() {
    if (!listenActive()) return;
    const mark = `${playback.play.surah}:${playback.play.current}:${playback.reciter.id}`;
    if (mark === listenLastSaved) return;
    listenLastSaved = mark;
    storageJsonSet(LISTEN_LAST_KEY, { s: playback.play.surah, a: isSurahOnly() ? 1 : playback.play.current, q: playback.reciter.id, at: Date.now() });
  }
  function listenAyahCount(n) {
    n = Number(n) || 0;
    return `${ar(n)} ${n >= 3 && n <= 10 ? "آيات" : "آية"}`;
  }
  function listenFavorites() {
    const v = storageJsonGet(LISTEN_FAVS_KEY, []);
    return Array.isArray(v) ? v.map(Number).filter((n) => n >= 1 && n <= 114) : [];
  }
  function listenIsFavorite(s) {
    return listenFavorites().includes(Number(s));
  }
  function listenToggleFavorite(s) {
    s = Number(s);
    const list = listenFavorites(), on = !list.includes(s);
    storageJsonSet(LISTEN_FAVS_KEY, on ? [...list, s] : list.filter((n) => n !== s));
    showToast(on ? `أُضيفت سورة ${listenSurahName(s)} إلى المفضلة` : `أُزيلت سورة ${listenSurahName(s)} من المفضلة`);
    if (listenTab === "f") listenRedrawLists();
    else listenPaint();
  }
  function listenFriday() {
    return (/* @__PURE__ */ new Date()).getDay() === 5;
  }
  function listenOrdered(key, have) {
    const saved = storageJsonGet(key, []), set = new Set(have.map(Number));
    const head = (Array.isArray(saved) ? saved.map(Number) : []).filter((s) => set.has(s));
    return [...head, ...[...set].filter((s) => !head.includes(s)).sort((a, b) => a - b)];
  }
  function listenSortable(row, s, kind) {
    row.classList.add("zl-sortable");
    const h = document.createElement("button");
    h.type = "button";
    h.className = "zl-handle";
    h.setAttribute("aria-label", `اسحب لترتيب سورة ${listenSurahName(s)}`);
    h.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/></svg>';
    row.prepend(h);
    const save3 = () => {
      const host = row.parentElement;
      if (!host) return;
      const order = [...host.querySelectorAll(".zl-row[data-surah]")].map((r) => Number(r.dataset.surah));
      storageJsonSet(kind === "f" ? LISTEN_FAVS_KEY : LISTEN_DL_ORDER_KEY, order);
      if (playback.seqKind === kind && Array.isArray(playback.seqList)) {
        const keep = new Set(playback.seqList);
        playback.seqList = order.filter((x) => keep.has(x));
      }
    };
    h.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      row.classList.add("dragging");
      const move = (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest(".zl-row[data-surah]");
        if (!over || over === row || over.parentElement !== row.parentElement) return;
        const r = over.getBoundingClientRect(), before = ev.clientY < r.top + r.height / 2, ref2 = before ? over : over.nextSibling;
        if (ref2 !== row && ref2 !== row.nextSibling) over.parentElement.insertBefore(row, ref2);
      };
      const up = (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerup", up);
        document.removeEventListener("pointercancel", up);
        row.classList.remove("dragging");
        save3();
      };
      document.addEventListener("pointermove", move);
      document.addEventListener("pointerup", up);
      document.addEventListener("pointercancel", up);
    });
    h.addEventListener("keydown", (e) => {
      const sib = e.key === "ArrowUp" ? row.previousElementSibling : e.key === "ArrowDown" ? row.nextElementSibling : null;
      if (!sib) return;
      e.preventDefault();
      row.parentElement.insertBefore(row, e.key === "ArrowUp" ? sib : sib.nextSibling);
      save3();
      h.focus();
    });
  }
  function listenProgress() {
    const seg = tayassurProgress();
    if (seg) return seg;
    const d = Number(audio.duration), t = Number(audio.currentTime) || 0, max = maxAyah(playback.play.surah);
    const mode = audio.dataset.playMode;
    if ((mode === "surah" || mode === "gapless") && Number.isFinite(d) && d > 0) return { f: Math.min(1, t / d), t, d, timed: true };
    if (mode === "ayah") {
      const inner = Number.isFinite(d) && d > 0 ? Math.min(1, t / d) : 0;
      return { f: Math.min(1, (Number(playback.play.current) - 1 + inner) / Math.max(1, max)), timed: false };
    }
    return { f: 0, timed: false };
  }
  function listenArcPoint(f) {
    const a = Math.PI * Math.max(0, Math.min(1, f));
    return [110 + 96 * Math.cos(a), 110 - 96 * Math.sin(a)];
  }
  function listenPaintArc(f) {
    if (!listenPanel) return;
    const fill = listenPanel.querySelector(".zl-arc-fill"), knob = listenPanel.querySelector(".zl-arc-knob");
    if (fill) fill.style.strokeDashoffset = (ARC_LEN * (1 - f)).toFixed(1);
    if (knob) {
      const [x, y] = listenArcPoint(f);
      knob.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    }
  }
  function listenTick() {
    if (!listenIsOpen() || listenDrag) return;
    const p = listenActive() ? listenProgress() : { f: listenIdleFraction(), timed: false };
    listenPaintArc(p.f);
    const bar2 = listenPanel.querySelector(".zl-mini-bar i");
    if (bar2) bar2.style.transform = `scaleX(${p.f.toFixed(4)})`;
    const time = listenPanel.querySelector(".zl-time");
    if (time) {
      time.hidden = !p.timed;
      if (p.timed) time.innerHTML = `<bdi dir="ltr">${formatAudioTime(p.t)}</bdi> / <bdi dir="ltr">${formatAudioTime(p.d)}</bdi>`;
    }
  }
  function listenIdleFraction() {
    const st = listenCardState();
    if (playback.listenPending && playback.listenPending.s === st.s) return playback.listenPending.f;
    if (st.kind === "resume" && !isSurahOnly(st.r)) return (st.a - 1) / Math.max(1, maxAyah(st.s));
    return 0;
  }
  function listenIdleLabel(st, f) {
    if (isSurahOnly(st.r)) return f > 0 ? `من ${ar(Math.round(f * 100))}٪ من السورة` : "السورة كاملة";
    const max = maxAyah(st.s);
    return `الآية ${ar(Math.min(max, Math.floor(f * max) + 1))} من ${ar(max)}`;
  }
  function listenCardState() {
    if (listenActive()) return { kind: "now", s: playback.play.surah, a: playback.play.current, r: playback.reciter };
    if (playback.listenTarget) return { kind: "link", s: playback.listenTarget.surah, a: 1, r: playback.listenTarget.reciter };
    const last = listenLast();
    if (last) return { kind: "resume", s: last.s, a: last.a, r: RECITERS.find((x) => x.id === last.q) || playback.reciter };
    return { kind: "start", s: listenFriday() ? 18 : 1, a: 1, r: playback.reciter };
  }
  function listenAyahLine(st) {
    if (isSurahOnly(st.r)) return "السورة كاملة";
    const max = maxAyah(st.s);
    if (st.kind === "now" && audio.dataset.playMode === "basmala") return "البسملة";
    const seg = st.kind === "now" ? tayassurSegment() : null;
    if (seg) return seg.from === seg.to ? `الآية ${ar(seg.from)}` : `الآية ${ar(playback.play.current)}، من ${ar(seg.from)} إلى ${ar(seg.to)}`;
    if (st.kind !== "now" && playback.listenPending && playback.listenPending.s === st.s) return listenIdleLabel(st, playback.listenPending.f);
    return st.kind === "start" || st.kind === "link" ? listenAyahCount(max) : `الآية ${ar(st.a)} من ${ar(max)}`;
  }
  function listenPaint() {
    if (!listenIsOpen()) return;
    const st = listenCardState(), card = listenPanel.querySelector(".zl-card");
    const playing = st.kind === "now" && !audio.paused && !!audio.dataset.playMode;
    card.dataset.kind = st.kind;
    card.classList.toggle("playing", playing);
    const ty = st.kind === "now" && tayassurActive(), fv = st.kind === "now" && !ty && seqActive();
    card.classList.toggle("tayassur", ty);
    card.querySelector(".zl-eyebrow").innerHTML = ty || fv ? `<span class="zl-tag">${ty ? "ما تيسّر" : playback.seqKind === "d" ? "المنزّلة" : "المفضلة"}</span>${playing ? "" : playback.playbackWanted ? "جارٍ التحميل…" : "متوقفة مؤقتًا"}` : st.kind === "now" ? playing ? `<span class="zl-wave on" aria-hidden="true"><i></i><i></i><i></i><i></i></span>يُتلى الآن` : playback.playbackWanted ? "جارٍ تحميل التلاوة…" : "متوقفة مؤقتًا" : st.kind === "resume" ? "تابع الاستماع" : st.kind === "link" ? "استمع إلى السورة" : listenFriday() ? "سنّة يوم الجمعة" : "ابدأ الاستماع";
    card.querySelector(".zl-name").textContent = `سورة ${listenSurahName(st.s)}`;
    card.querySelector(".zl-ayah").textContent = listenAyahLine(st);
    const main = card.querySelector(".zl-main");
    main.innerHTML = playing ? LISTEN_ICONS.pause : LISTEN_ICONS.play;
    main.setAttribute("aria-label", playing ? "إيقاف مؤقت" : st.kind === "resume" ? "متابعة الاستماع" : "تشغيل");
    const whole = isSurahOnly(st.r);
    card.querySelector(".zl-prev").setAttribute("aria-label", ty ? "المقطع السابق" : whole ? "السورة السابقة" : "الآية السابقة");
    card.querySelector(".zl-next").setAttribute("aria-label", ty ? "المقطع التالي" : whole ? "السورة التالية" : "الآية التالية");
    const tyBtn = card.querySelector(".zl-tayassur");
    tyBtn.classList.toggle("on", ty);
    tyBtn.setAttribute("aria-pressed", String(ty));
    const up = card.querySelector(".zl-upnext"), next = ty ? tayassurNext() : null;
    up.hidden = !next;
    up.textContent = next ? `التالي: ${tayassurRefLabel(next)}` : "";
    const rep = card.querySelector(".zl-repeat");
    rep.classList.toggle("on", playback.repeatMode !== "off");
    rep.dataset.badge = playback.repeatMode === "one" ? "١" : playback.repeatMode === "all" ? "∞" : "";
    rep.setAttribute("aria-pressed", String(playback.repeatMode !== "off"));
    rep.setAttribute("aria-label", playback.repeatMode === "one" ? "تكرار السورة" : playback.repeatMode === "all" ? "تكرار المصحف" : "التكرار متوقف");
    const heart = card.querySelector(".zl-heart"), fav = listenIsFavorite(st.s);
    heart.classList.toggle("on", fav);
    heart.setAttribute("aria-pressed", String(fav));
    heart.setAttribute("aria-label", fav ? `إزالة سورة ${listenSurahName(st.s)} من المفضلة` : `إضافة سورة ${listenSurahName(st.s)} إلى المفضلة`);
    const more = card.querySelector(".zl-more");
    more.classList.toggle("on", !!(playback.sleepDeadline || playback.sleepAfterSurah) || playback.play.speed !== 1);
    card.querySelector(".zl-qari-mono").textContent = listenMonogram(st.r);
    card.querySelector(".zl-qari-name").textContent = listenReciterName(st.r);
    const dl = card.querySelector(".zl-dl");
    dl.disabled = ty;
    dl.tabIndex = ty ? -1 : 0;
    dl.parentElement.classList.toggle("off", ty);
    if (dl.dataset.audioDownload !== String(st.s)) {
      dl.dataset.audioDownload = String(st.s);
      bindListenDownload(dl, st.s);
    } else refreshAudioDownloadButton(dl, st.s).then(() => listenLabelDownload(dl)).catch(() => {
    });
    listenPanel.querySelector(".zl-mini-name").textContent = `سورة ${listenSurahName(st.s)}`;
    listenPanel.querySelector(".zl-mini-ayah").textContent = listenAyahLine(st);
    listenPanel.querySelector(".zl-mini-wave").classList.toggle("on", playing);
    const miniPlay = listenPanel.querySelector(".zl-mini-play");
    miniPlay.innerHTML = playing ? LISTEN_ICONS.pause : LISTEN_ICONS.play;
    miniPlay.setAttribute("aria-label", playing ? "إيقاف مؤقت" : "تشغيل");
    listenPanel.querySelectorAll(".zl-row[data-surah]").forEach((row) => {
      const on = st.kind === "now" && Number(row.dataset.surah) === Number(st.s);
      row.classList.toggle("now", on);
      row.classList.toggle("playing", on && playing);
    });
    listenTick();
    listenRemember();
  }
  function listenReciterName(r) {
    return String(r?.name || "").replace(/^فضيلة\s+/, "").replace(/\s+—\s+السور كاملة$/, "");
  }
  function listenMonogram(r) {
    const name = String(r?.name || "").replace(/^فضيلة\s+الشيخ\s+/, "").trim();
    return name.charAt(0) || "ق";
  }
  function listenLabelDownload(btn) {
    const label3 = btn.parentElement?.querySelector(".zl-dl-label");
    if (!label3) return;
    label3.textContent = btn.classList.contains("downloaded") ? "منزّلة" : btn.classList.contains("downloading") ? "جارٍ التنزيل" : "تنزيل";
  }
  function bindListenDownload(btn, s) {
    bindSurahDownloadButton(btn, s);
    const sync = () => listenLabelDownload(btn);
    new MutationObserver(sync).observe(btn, { attributes: true, attributeFilter: ["class"] });
    sync();
  }
  function listenQuietReciter(r, { persist = true } = {}) {
    if (!r || r.id === playback.reciter.id) return;
    playback.reciter = r;
    if (persist) storageJsonSet(STORAGE_KEYS.qari, playback.reciter);
    playback.activeSegment = null;
    playback.activeTimingRows = null;
    releaseAudioPreload();
    delete audio.dataset.source;
    delete audio.dataset.playMode;
  }
  async function listenPlaySurah(s, a = 1, { seq = null, kind = "" } = {}) {
    s = Math.max(1, Math.min(114, Number(s) || 1));
    tayassurStop();
    playback.seqList = seq ? seq.map(Number) : null;
    playback.seqKind = seq ? kind : "";
    if (seq && playback.queueActive) detachQueue();
    playback.listenPending = null;
    playback.listenSeekAfterLoad = null;
    if (playback.listenTarget) listenQuietReciter(playback.listenTarget.reciter, { persist: false });
    if (!navigator.onLine && !await ensureOfflinePlaybackReciter(s, { chooseWhenMultiple: !playback.listenTarget, confirmDifferent: !!playback.listenTarget })) return;
    playback.listenTarget = null;
    setIndexPlaybackBoundary(null);
    playback.continuousMode = true;
    storageSet(STORAGE_KEYS.continuous, "1");
    const from = isSurahOnly() ? 1 : Math.max(1, Math.min(maxAyah(s), Number(a) || 1));
    playback.play = { surah: s, from, to: from, current: from, repeatAyah: 1, repeatAyahLeft: 1, repeatGroup: 1, repeatGroupLeft: 1, repeatSurah: 1, repeatSurahLeft: 1, speed: playback.play.speed || 1 };
    playback.pendingSurahBasmala = from === 1 && s !== 1 && s !== 9;
    playback.basmalaFallbackTarget = null;
    await playCurrent(false);
  }
  async function listenMain() {
    const st = listenCardState();
    if (st.kind === "now") {
      document.getElementById("panelPlay").click();
      return;
    }
    if (st.kind === "resume") listenQuietReciter(st.r);
    const pend = playback.listenPending && playback.listenPending.s === st.s ? playback.listenPending.f : null;
    if (pend !== null) {
      if (isSurahOnly(st.r)) {
        await listenPlaySurah(st.s, 1);
        if (pend > 0) playback.listenSeekAfterLoad = pend;
        listenApplyPendingSeek();
        return;
      }
      await listenPlaySurah(st.s, Math.min(maxAyah(st.s), Math.floor(pend * maxAyah(st.s)) + 1));
      return;
    }
    await listenPlaySurah(st.s, st.kind === "resume" ? st.a : 1);
  }
  function listenApplyPendingSeek() {
    const f = playback.listenSeekAfterLoad, d = Number(audio.duration);
    if (f === null || audio.dataset.playMode !== "surah" || !(Number.isFinite(d) && d > 0)) return;
    playback.listenSeekAfterLoad = null;
    try {
      audio.currentTime = f * d;
    } catch (_) {
    }
  }
  async function listenStep(dir) {
    if (listenActive()) {
      await stepPlayer(dir);
      return;
    }
    const st = listenCardState();
    const s = Math.max(1, Math.min(114, st.s + dir));
    if (st.kind === "resume") listenQuietReciter(st.r);
    await listenPlaySurah(s, 1);
  }
  function listenArcFraction(e, svg) {
    const box = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
    const x = vb.x + (e.clientX - box.left) * vb.width / box.width, y = vb.y + (e.clientY - box.top) * vb.height / box.height;
    if (y > 110) return x >= 110 ? 0 : 1;
    const a = Math.atan2(110 - y, x - 110);
    return Math.max(0, Math.min(1, a / Math.PI));
  }
  async function listenSeekTo(f) {
    if (!listenActive()) return;
    if (await tayassurSeekTo(f)) return;
    const mode = audio.dataset.playMode, d = Number(audio.duration);
    if (mode === "surah" && Number.isFinite(d) && d > 0) {
      try {
        audio.currentTime = f * d;
      } catch (_) {
      }
      return;
    }
    if (mode === "gapless" && Number.isFinite(d) && d > 0 && Array.isArray(playback.activeTimingRows)) {
      const target = f * d, row = timingRowAt(target);
      if (row) {
        playback.activeSegment = { start: Number(row.start_time) / 1e3, end: Number(row.end_time) / 1e3 };
        const a2 = Number(row.ayah);
        if (a2 && a2 !== playback.play.current) {
          playback.play.current = a2;
          playback.play.repeatAyahLeft = playback.play.repeatAyah;
          playback.continuousStopRef = null;
          updatePlayer();
        }
      }
      try {
        audio.currentTime = target;
      } catch (_) {
      }
      return;
    }
    const max = maxAyah(playback.play.surah), a = Math.max(1, Math.min(max, Math.floor(f * max) + 1));
    if (a !== playback.play.current) await movePlayerTo({ s: playback.play.surah, a });
  }
  function listenBindArc(svg) {
    const label3 = () => listenPanel?.querySelector(".zl-ayah");
    svg.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      svg.setPointerCapture?.(e.pointerId);
      listenDrag = { f: listenArcFraction(e, svg) };
      listenPaintArc(listenDrag.f);
      svg.classList.add("dragging");
    });
    svg.addEventListener("pointermove", (e) => {
      if (!listenDrag) return;
      listenDrag.f = listenArcFraction(e, svg);
      listenPaintArc(listenDrag.f);
      const el3 = label3();
      if (el3 && !listenActive()) {
        el3.textContent = listenIdleLabel(listenCardState(), listenDrag.f);
        return;
      }
      if (el3 && tayassurActive()) {
        const seg = tayassurSegment(), a = tayassurAyahAt(listenDrag.f);
        el3.textContent = listenDrag.f >= TAYASSUR_NEXT_AT ? "المقطع التالي" : `الآية ${ar(a)}، من ${ar(seg.from)} إلى ${ar(seg.to)}`;
        return;
      }
      if (el3) {
        if (isSurahOnly() || audio.dataset.playMode === "surah") {
          const d = Number(audio.duration);
          if (d > 0) el3.textContent = formatAudioTime(listenDrag.f * d);
        } else if (audio.dataset.playMode === "gapless" && Number(audio.duration) > 0) {
          const row = timingRowAt(listenDrag.f * audio.duration);
          if (row) el3.textContent = `الآية ${ar(row.ayah)} من ${ar(maxAyah(playback.play.surah))}`;
        } else {
          const max = maxAyah(playback.play.surah);
          el3.textContent = `الآية ${ar(Math.min(max, Math.floor(listenDrag.f * max) + 1))} من ${ar(max)}`;
        }
      }
    });
    const end = async () => {
      if (!listenDrag) return;
      const f = listenDrag.f;
      listenDrag = null;
      svg.classList.remove("dragging");
      if (!listenActive()) {
        playback.listenPending = { s: listenCardState().s, f };
        listenPaint();
        return;
      }
      await listenSeekTo(f);
      listenPaint();
    };
    svg.addEventListener("pointerup", end);
    svg.addEventListener("pointercancel", () => {
      listenDrag = null;
      svg.classList.remove("dragging");
      listenPaint();
    });
  }
  function listenOpenReciters() {
    const offline = audioOfflinePackages(), count = (id) => Object.keys(offline).filter((k) => k.startsWith(id + ":")).length;
    const selected = listenCardState().r, ty = tayassurActive();
    const rows = RECITERS.map((r) => {
      const whole = isSurahOnly(r), n = count(r.id), on = r.id === selected.id, off = ty && whole;
      const meta = [whole ? "السورة كاملة" : "تتبع الآيات"];
      if (n) meta.push(n === 1 ? "سورة منزّلة" : `${ar(n)} سور منزّلة`);
      if (off) meta.splice(0, meta.length, "غير متاح في «ما تيسّر»");
      return `<button type="button" class="zl-qrow${on ? " on" : ""}" data-qari="${escapeHtml(r.id)}" aria-pressed="${on}"${off ? " disabled" : ""}><span class="zl-qmono">${escapeHtml(listenMonogram(r))}</span><span class="zl-qcopy"><b>${escapeHtml(listenReciterName(r))}</b><small><i class="zl-dot${whole ? " whole" : ""}"></i>${meta.join("، ")}</small></span>${on ? `<span class="zl-qcheck">${LISTEN_ICONS.check}</span>` : ""}</button>`;
    }).join("");
    const b = sheet("اختر القارئ", `<div class="zl-legend"><span><i class="zl-dot"></i>تتبع الآيات في المصحف</span><span><i class="zl-dot whole"></i>السورة كاملة</span></div><div class="zl-qlist">${rows}</div>`);
    b.classList.add("player-backdrop", "zl-sheet");
    b.querySelectorAll("[data-qari]").forEach((btn) => btn.onclick = async () => {
      const r = RECITERS.find((x) => x.id === btn.dataset.qari);
      b.remove();
      if (!r || r.id === selected.id) return;
      if (listenActive()) {
        const q = document.getElementById("panelQari");
        populateReciters();
        q.value = r.id;
        q.dispatchEvent(new Event("change"));
      } else if (playback.listenTarget) {
        playback.listenTarget.reciter = r;
        storageJsonSet(STORAGE_KEYS.qari, r);
        setListenUrl();
      } else {
        const last = listenLast();
        listenQuietReciter(r);
        if (last) storageJsonSet(LISTEN_LAST_KEY, { s: last.s, a: last.a, q: r.id, at: Date.now() });
        updatePlayer();
      }
      listenPaint();
      listenRedrawLists();
    });
  }
  function queueSummary() {
    const n = playback.playbackQueue.length;
    if (!n) return "رتّب السور التي تريد سماعها";
    const count = n === 1 ? "سورة واحدة" : n === 2 ? "سورتان" : n <= 10 ? `${ar(n)} سور` : `${ar(n)} سورة`;
    return playback.queueActive ? `مفعّلة، فيها ${count}` : `فيها ${count}، غير مفعّلة`;
  }
  function listenOpenMore() {
    const speedsRow = [0.75, 1, 1.25, 1.5, 2].map((v) => `<button type="button" class="${playback.play.speed === v ? "on" : ""}" data-speed="${v}"><bdi dir="ltr">${ar(String(v)).replace(".", "٫")}×</bdi></button>`).join("");
    const timer = playback.sleepAfterSurah ? "بعد نهاية السورة" : playback.sleepDeadline ? `بعد ${formatAudioTime(Math.ceil((playback.sleepDeadline - Date.now()) / 1e3))}` : "غير مفعّل";
    const b = sheet("خيارات الاستماع", `<div class="zl-more-sheet">
    <div class="zl-more-block"><div class="zl-more-title">السرعة</div><div class="zl-speeds">${speedsRow}</div></div>
    <button type="button" class="zl-more-row" data-more="timer"><span class="zl-more-ico"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="7"/><path d="M12 9v4l3 2M9 2h6M12 2v3"/></svg></span><span class="zl-more-copy"><b>مؤقت الإيقاف</b><small>${timer}</small></span>${LISTEN_ICONS.chevron}</button>
    <button type="button" class="zl-more-row" data-more="continue" role="switch" aria-checked="${playback.continuousMode}"><span class="zl-more-ico"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h11M4 12h8M4 17h6"/><path d="m15 13 5 3.5-5 3.5Z"/></svg></span><span class="zl-more-copy"><b>متابعة التلاوة</b><small>إذا انتهت السورة تبدأ التي بعدها</small></span><span class="zl-switch" aria-hidden="true"></span></button>
    <button type="button" class="zl-more-row" data-more="queue"><span class="zl-more-ico"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h12M4 11h12M4 16h7"/><path d="m15 14 5 3-5 3Z"/></svg></span><span class="zl-more-copy"><b>قائمة التشغيل</b><small>${queueSummary()}</small></span>${LISTEN_ICONS.chevron}</button>
    <button type="button" class="zl-more-row" data-more="share"><span class="zl-more-ico">${HUB_SHARE_ICON}</span><span class="zl-more-copy"><b>مشاركة مشغّل التلاوة</b></span>${LISTEN_ICONS.chevron}</button>
  </div>`);
    b.classList.add("player-backdrop", "zl-sheet");
    b.querySelectorAll("[data-speed]").forEach((btn) => btn.onclick = () => {
      playback.play.speed = Number(btn.dataset.speed) || 1;
      audio.playbackRate = playback.play.speed;
      updatePlayer();
      b.querySelectorAll("[data-speed]").forEach((x) => x.classList.toggle("on", x === btn));
    });
    b.querySelector('[data-more="timer"]').onclick = () => {
      b.remove();
      document.getElementById("sleepTimer").click();
    };
    b.querySelector('[data-more="queue"]').onclick = () => {
      b.remove();
      openPlaybackQueue();
    };
    b.querySelector('[data-more="share"]').onclick = () => {
      b.remove();
      shareHubPayload({ title: "مشغّل التلاوة | زاد الخير", url: new URL("/quran-listen/", location.origin).href });
    };
    b.querySelector('[data-more="continue"]').onclick = (e) => {
      document.getElementById("continuousBtn").click();
      e.currentTarget.setAttribute("aria-checked", String(playback.continuousMode));
    };
  }
  function listenOnDownloaded(pkg) {
    if (!listenIsOpen() || !pkg?.key) return;
    const [id, sRaw] = String(pkg.key).split(":"), s = Number(sRaw), r = RECITERS.find((x) => x.id === id);
    if (playback.listenTarget) return;
    if (!r || r.id === playback.reciter.id) return;
    if (listenActive() && Number(playback.play.surah) !== s) {
      showToast(`نُزّلت سورة ${listenSurahName(s)} بصوت ${listenReciterName(r)}`);
      return;
    }
    if (listenActive()) {
      const q = document.getElementById("panelQari");
      populateReciters();
      q.value = r.id;
      q.dispatchEvent(new Event("change"));
    } else {
      listenQuietReciter(r);
      const last = listenLast();
      storageJsonSet(LISTEN_LAST_KEY, last && last.s === s ? { ...last, q: r.id, at: Date.now() } : { s, a: 1, q: r.id, at: Date.now() });
      updatePlayer();
    }
    listenPaint();
  }
  async function listenReadAlong() {
    const st = listenCardState();
    closeListenPage({ readAlong: true });
    if (!reading.readerBooted) loading.classList.remove("hide");
    enterReaderSurface({ consumeTarget: true });
    reading.readerReturnToListen = true;
    if (st.kind === "now") {
      collapsePlayer();
      const k = `${playback.play.surah}:${playback.play.current}`;
      const p = isSurahOnly() ? Number(reading.chapterMap.get(Number(playback.play.surah))?.pages?.[0] || 1) : await getVersePage(k);
      await go(p || reading.currentPage);
      syncPlaybackSelectionInBackground(playback.playbackRequestId);
    } else {
      const p = isSurahOnly(st.r) ? Number(reading.chapterMap.get(st.s)?.pages?.[0] || 1) : await getVersePage(`${st.s}:${st.a}`);
      await go(p || 1);
    }
    armReaderBackGuard();
  }
  function listenShareSurah(s) {
    const url = new URL(`/quran-listen/${s}/`, location.origin);
    url.searchParams.set("qari", listenCardState().r.id);
    shareHubPayload({ title: `استماع إلى سورة ${listenSurahName(s)} | زاد الخير`, url: url.href });
  }
  function listenShare() {
    listenShareSurah(listenCardState().s);
  }
  function listenSurahRow(ch) {
    const s = Number(ch.id), row = document.createElement("div");
    row.className = "zl-row";
    row.dataset.surah = String(s);
    row.dataset.find = compactArabic(`${ch.name_arabic} ${s}`);
    row.innerHTML = `<span class="zl-num">${ar(s)}</span><button type="button" class="zl-row-main" aria-label="تشغيل سورة ${escapeHtml(ch.name_arabic)}"><b>سورة ${escapeHtml(ch.name_arabic)}</b><small>${revelationArabic(ch.revelation_place)}، ${listenAyahCount(ch.verses_count)}</small></button><button type="button" class="zl-row-dl quran-index-action download"></button><button type="button" class="zl-row-share" aria-label="مشاركة سورة ${escapeHtml(ch.name_arabic)}">${HUB_SHARE_ICON}</button>`;
    row.querySelector(".zl-row-main").onclick = () => listenPlaySurah(s, 1);
    row.querySelector(".zl-row-share").onclick = () => listenShareSurah(s);
    bindSurahDownloadButton(row.querySelector(".zl-row-dl"), s);
    return row;
  }
  function listenDrawSurahs(host) {
    const frag = document.createDocumentFragment();
    [...reading.chapterMap.values()].sort((a, b) => a.id - b.id).forEach((ch) => frag.appendChild(listenSurahRow(ch)));
    host.replaceChildren(frag);
  }
  function listenDrawDownloaded(host) {
    const bySurah = /* @__PURE__ */ new Map();
    for (const key of Object.keys(audioOfflinePackages())) {
      const [id, sRaw] = key.split(":"), s = Number(sRaw), r = RECITERS.find((x) => x.id === id);
      if (!r || !(s >= 1 && s <= 114)) continue;
      if (!bySurah.has(s)) bySurah.set(s, []);
      bySurah.get(s).push(r);
    }
    if (!bySurah.size) {
      host.innerHTML = `<div class="zl-empty"><b>لا توجد سور منزّلة بعد</b><span>اضغط زر التنزيل بجانب أي سورة لتسمعها دون اتصال.</span></div>`;
      return;
    }
    const frag = document.createDocumentFragment(), order = listenOrdered(LISTEN_DL_ORDER_KEY, [...bySurah.keys()]);
    order.forEach((s) => {
      const ch = reading.chapterMap.get(s);
      if (!ch) return;
      const row = listenSurahRow(ch), list = bySurah.get(s);
      row.querySelector(".zl-row-main small").textContent = list.map((r) => r.name.replace(/^فضيلة\s+الشيخ\s+/, "")).join("، ");
      const go2 = () => {
        if (!list.some((r) => r.id === playback.reciter.id)) listenQuietReciter(list[0]);
        const rid = playback.reciter.id, seq = listenOrdered(LISTEN_DL_ORDER_KEY, [...bySurah.keys()]).filter((x) => bySurah.get(x).some((r) => r.id === rid));
        listenPlaySurah(s, 1, { seq, kind: "d" });
        listenPaint();
      };
      row.querySelector(".zl-row-main").onclick = go2;
      listenSortable(row, s, "d");
      frag.appendChild(row);
    });
    host.replaceChildren(frag);
  }
  function listenDrawFavorites(host) {
    const list = listenFavorites();
    if (!list.length) {
      host.innerHTML = `<div class="zl-empty"><b>لا توجد سور مفضلة بعد</b><span>اضغط القلب في المشغّل لتضيف السورة التي تُتلى إلى المفضلة.</span></div>`;
      return;
    }
    const frag = document.createDocumentFragment();
    list.forEach((s) => {
      const ch = reading.chapterMap.get(s);
      if (!ch) return;
      const row = listenSurahRow(ch);
      row.querySelector(".zl-row-main").onclick = () => listenPlaySurah(s, 1, { seq: listenFavorites(), kind: "f" });
      listenSortable(row, s, "f");
      frag.appendChild(row);
    });
    host.replaceChildren(frag);
  }
  function listenRedrawLists() {
    if (!listenIsOpen()) return;
    const host = listenPanel.querySelector(".zl-list");
    if (listenTab === "f") listenDrawFavorites(host);
    else if (listenTab === "d") listenDrawDownloaded(host);
    else listenDrawSurahs(host);
    listenFilter();
    listenPaint();
  }
  function listenFilter() {
    const input = listenPanel?.querySelector(".zl-search input");
    if (!input) return;
    const q = compactArabic(input.value || "").replace(/^سوره?/, "");
    listenPanel.querySelectorAll(".zl-list .zl-row[data-find]").forEach((row) => {
      row.hidden = !!q && !row.dataset.find.includes(q);
    });
  }
  function listenSetTab(kind) {
    listenTab = ["s", "f", "d"].includes(kind) ? kind : "s";
    listenPanel.querySelectorAll(".zl-seg button").forEach((b) => b.classList.toggle("on", b.dataset.tab === listenTab));
    listenPanel.querySelector(".zl-search").hidden = listenTab !== "s";
    listenRedrawLists();
  }
  function listenAppTabs() {
    return READER_APP_TABS.replace('style="--app-tab-i:1"', 'style="--app-tab-i:2"').replace(' aria-current="page" data-app-tab="quran"', ' data-app-tab="quran"').replace('data-app-tab="listen"', 'aria-current="page" data-app-tab="listen"');
  }
  function openListenPage() {
    if (listenIsOpen()) {
      listenPaint();
      return;
    }
    setListenUrl(reading.readerReturnToListen ? listenReturnUrl : null);
    listenReturnUrl = null;
    reading.readerReturnToListen = false;
    document.querySelector(".quran-index")?.remove();
    if (!playback.listenTarget) tayassurRestore();
    const picks = (listenFriday() ? LISTEN_PICKS : LISTEN_PICKS.slice(1).concat(18)).map((s) => `<button type="button" class="zl-chip${listenFriday() && s === 18 ? " gold" : ""}" data-pick="${s}">${escapeHtml(listenSurahName(s))}${listenFriday() && s === 18 ? " · يوم الجمعة" : ""}</button>`).join("");
    const panel = document.createElement("section");
    panel.className = "zad-listen";
    panel.setAttribute("aria-label", "مشغّل التلاوة");
    panel.innerHTML = `<div class="zl-pattern" aria-hidden="true"></div><div class="zl-mini" aria-hidden="true"><button type="button" class="zl-mini-open"><span class="zl-wave zl-mini-wave" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="zl-mini-copy"><span class="zl-mini-name"></span><small class="zl-mini-ayah"></small></span></button><button type="button" class="zl-mini-play" tabindex="-1"></button><span class="zl-mini-bar" aria-hidden="true"><i></i></span></div>
  <div class="zl-scroll">
    <header class="zl-head"><h1>مشغّل التلاوة</h1><button type="button" class="zl-theme" aria-label="${document.documentElement.dataset.theme === "dark" ? "تفعيل الوضع النهاري" : "تفعيل الوضع الليلي"}"><svg class="zl-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.2 15.4A8.6 8.6 0 0 1 8.6 3.8a8.8 8.8 0 1 0 11.6 11.6Z"/></svg><svg class="zl-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg></button></header>
    <section class="zl-card" aria-label="مشغّل التلاوة"><div class="zl-card-pattern" aria-hidden="true"></div>
      <button type="button" class="zl-heart" aria-pressed="false">${LISTEN_ICONS.heart}</button>
      <div class="zl-eyebrow"></div>
      <div class="zl-arc">
        <svg viewBox="-8 -2 236 124" aria-label="موضع التلاوة، اسحب للتنقل" role="img">
          <path class="zl-arc-track" d="M 206 110 A 96 96 0 0 0 14 110"/>
          <path class="zl-arc-fill" d="M 206 110 A 96 96 0 0 0 14 110"/>
          <path class="zl-arc-hit" d="M 206 110 A 96 96 0 0 0 14 110"/>
          <g class="zl-arc-knob" transform="translate(206 110)"><circle r="13" class="halo"/><circle r="7" class="dot"/></g>
        </svg>
        <div class="zl-arc-label"><div class="zl-name"></div><div class="zl-ayah"></div><div class="zl-time" hidden></div></div>
      </div>
      <div class="zl-upnext" hidden></div>
      <div class="zl-controls">
        <button type="button" class="zl-ctl zl-more" aria-label="خيارات الاستماع">${LISTEN_ICONS.more}</button>
        <button type="button" class="zl-ctl zl-prev">${LISTEN_ICONS.prev}</button>
        <button type="button" class="zl-main"></button>
        <button type="button" class="zl-ctl zl-next">${LISTEN_ICONS.next}</button>
        <button type="button" class="zl-ctl zl-repeat">${LISTEN_ICONS.repeat}</button>
      </div>
      <button type="button" class="zl-qari"><span class="zl-qari-mono"></span><span class="zl-qari-name"></span>${LISTEN_ICONS.chevron}</button>
      <div class="zl-actions">
        <button type="button" class="zl-act zl-read">${LISTEN_ICONS.read}<span>اقرأ مع التلاوة</span></button>
        <button type="button" class="zl-act zl-tayassur" aria-pressed="false">${LISTEN_ICONS.tayassur}<span>ما تيسّر</span></button>
        <span class="zl-act zl-act-dl"><button type="button" class="zl-dl quran-index-action download"></button><span class="zl-dl-label">تنزيل</span></span>
        <button type="button" class="zl-act zl-share">${HUB_SHARE_ICON}<span>مشاركة</span></button>
      </div>
    </section>
    <section class="zl-picks" aria-label="مختارات"><h2>مختارات</h2><div class="zl-chips">${picks}</div></section>
    <section class="zl-browse">
      <div class="zl-seg" role="tablist"><button type="button" data-tab="s" class="on">السور</button><button type="button" data-tab="f">المفضلة</button><button type="button" data-tab="d">المنزّلة</button></div>
      <label class="zl-search">${LISTEN_ICONS.search}<input type="search" placeholder="ابحث عن سورة" aria-label="ابحث عن سورة" enterkeyhint="search"></label>
      <div class="zl-list"></div>
    </section>
  </div>${listenAppTabs()}`;
    document.body.appendChild(panel);
    listenPanel = panel;
    document.body.classList.add("zl-open");
    const card = panel.querySelector(".zl-card"), scroll = panel.querySelector(".zl-scroll");
    card.querySelector(".zl-main").onclick = listenMain;
    card.querySelector(".zl-prev").onclick = () => listenStep(-1);
    card.querySelector(".zl-next").onclick = () => listenStep(1);
    card.querySelector(".zl-repeat").onclick = () => {
      document.getElementById("repeatBtn").click();
      listenPaint();
    };
    card.querySelector(".zl-more").onclick = listenOpenMore;
    card.querySelector(".zl-qari").onclick = listenOpenReciters;
    card.querySelector(".zl-read").onclick = listenReadAlong;
    card.querySelector(".zl-tayassur").onclick = tayassurToggle;
    card.querySelector(".zl-share").onclick = listenShare;
    panel.querySelector(".zl-theme").onclick = (e) => {
      const dark = (document.documentElement.dataset.theme || "light") !== "dark";
      setTheme(dark ? "dark" : "light");
      e.currentTarget.setAttribute("aria-label", dark ? "تفعيل الوضع النهاري" : "تفعيل الوضع الليلي");
    };
    card.querySelector(".zl-heart").onclick = () => listenToggleFavorite(listenCardState().s);
    listenBindArc(card.querySelector(".zl-arc svg"));
    panel.querySelector(".zl-mini-open").onclick = () => scroll.scrollTo({ top: 0, behavior: "smooth" });
    panel.querySelector(".zl-mini-play").onclick = listenMain;
    panel.querySelectorAll("[data-pick]").forEach((b) => b.onclick = () => listenPlaySurah(Number(b.dataset.pick), 1));
    panel.querySelectorAll(".zl-seg button").forEach((b) => b.onclick = () => listenSetTab(b.dataset.tab));
    panel.querySelector(".zl-search input").addEventListener("input", listenFilter);
    const mini = panel.querySelector(".zl-mini");
    listenObserver = new IntersectionObserver(([entry]) => {
      const show = !entry.isIntersecting;
      mini.classList.toggle("show", show);
      mini.setAttribute("aria-hidden", String(!show));
      mini.querySelector(".zl-mini-play").tabIndex = show ? 0 : -1;
    }, { root: scroll, threshold: 0, rootMargin: "-40px 0px 0px 0px" });
    listenObserver.observe(card.querySelector(".zl-controls"));
    bindListenTabs(panel);
    listenSetTab(listenTab);
  }
  function closeListenPage({ readAlong = false } = {}) {
    listenObserver?.disconnect();
    listenObserver = null;
    listenPanel?.remove();
    listenPanel = null;
    document.body.classList.remove("zl-open");
    readerAfterListen();
    if (readAlong) {
      listenReturnUrl = location.href;
      history.replaceState(history.state, "", "/quran-read/");
    } else {
      playback.listenTarget = null;
      history.replaceState(history.state, "", "/quran-read/?from=zad");
    }
  }
  function setListenUrl(returnUrl = null) {
    const current3 = new URL(location.href);
    const target = playback.listenTarget ? `/quran-listen/${playback.listenTarget.surah}/` : "/quran-listen/";
    const url = new URL(returnUrl || (directQuranPath()?.mode === "listen" ? current3.href : target), current3.origin);
    if (current3.searchParams.get("from") === "zad") url.searchParams.set("from", "zad");
    if (playback.listenTarget) url.searchParams.set("qari", playback.listenTarget.reciter.id);
    if (url.href !== current3.href) history.replaceState(history.state, "", url.href);
  }
  function bindListenTabs(panel) {
    const tabs = panel.querySelector(".reader-app-tabs");
    if (!tabs) return;
    tabs.querySelector('[data-app-tab="listen"]')?.addEventListener("click", (e) => {
      e.preventDefault();
      panel.querySelector(".zl-scroll").scrollTo({ top: 0, behavior: "smooth" });
    });
    tabs.querySelector('[data-app-tab="quran"]')?.addEventListener("click", (e) => {
      e.preventDefault();
      closeListenPage();
      openQuranIndex("s", { home: true });
    });
    tabs.querySelectorAll("a[data-app-tab]:not([data-app-tab=quran]):not([data-app-tab=listen])").forEach((link) => link.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      e.preventDefault();
      const links = [...tabs.querySelectorAll("a[data-app-tab]")];
      links.forEach((a) => a === link ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
      tabs.style.setProperty("--app-tab-i", String(links.indexOf(link)));
      const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      setTimeout(() => {
        location.href = link.getAttribute("href");
      }, still ? 0 : 280);
    }));
  }
  function initListen() {
    window.addEventListener("pageshow", (event) => {
      if (!event.persisted) return;
      document.querySelectorAll(".reader-app-tabs").forEach((tabs) => {
        const current3 = tabs.closest(".zad-listen") ? "listen" : "quran";
        const links = [...tabs.querySelectorAll("a[data-app-tab]")];
        links.forEach((a, i) => {
          if (a.dataset.appTab === current3) {
            a.setAttribute("aria-current", "page");
            tabs.style.setProperty("--app-tab-i", String(i));
          } else a.removeAttribute("aria-current");
        });
      });
    });
    audio.addEventListener("timeupdate", () => {
      if (listenIsOpen()) listenTick();
    });
    audio.addEventListener("loadedmetadata", () => {
      listenApplyPendingSeek();
      if (listenIsOpen()) listenTick();
    });
    audio.addEventListener("durationchange", listenApplyPendingSeek);
    window.addEventListener("storage", (e) => {
      if (e.key === LISTEN_FAVS_KEY || e.key === null) listenRedrawLists();
    });
  }

  // src/reader/player-ui.mjs
  function mediaReady() {
    if (audio.readyState >= 1) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => bad(), 15e3);
      const ok = () => {
        cleanup();
        resolve();
      }, bad = () => {
        cleanup();
        reject(new Error("audio metadata"));
      };
      const cleanup = () => {
        clearTimeout(timer);
        audio.removeEventListener("loadedmetadata", ok);
        audio.removeEventListener("error", bad);
      };
      audio.addEventListener("loadedmetadata", ok, { once: true });
      audio.addEventListener("error", bad, { once: true });
    });
  }
  function formatAudioTime(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(total / 3600), m = Math.floor(total % 3600 / 60), sec = total % 60;
    const raw2 = h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
    return ar(raw2);
  }
  function timedSurahProgressMode() {
    return playback.continuousMode && audio.dataset.playMode === "gapless" && Array.isArray(playback.activeTimingRows) && playback.activeTimingRows.length > 0 && Number.isFinite(audio.duration) && audio.duration > 0;
  }
  function audioProgressScope() {
    if (timedSurahProgressMode()) return { start: 0, end: audio.duration, current: audio.currentTime || 0, surah: true };
    if (playback.activeSegment) return { start: playback.activeSegment.start, end: playback.activeSegment.end, current: audio.currentTime || playback.activeSegment.start, surah: false };
    if (Number.isFinite(audio.duration) && audio.duration > 0) return { start: 0, end: audio.duration, current: audio.currentTime || 0, surah: false };
    return { start: 0, end: 0, current: 0, surah: false };
  }
  function paintAudioProgress(value = null) {
    const scope = audioProgressScope(), span = Math.max(0, scope.end - scope.start);
    const p = value === null ? span ? Math.max(0, Math.min(1, (scope.current - scope.start) / span)) : 0 : Math.max(0, Math.min(1, Number(value) || 0));
    const fill = document.getElementById("progressFill"), seek = document.getElementById("progressSeek");
    if (fill) fill.style.width = p * 100 + "%";
    if (seek && !playback.progressSeeking) seek.value = String(Math.round(p * 1e3));
    const current3 = document.getElementById("audioTimeCurrent"), total = document.getElementById("audioTimeTotal");
    if (current3) current3.textContent = formatAudioTime(span * p);
    if (total) total.textContent = formatAudioTime(span);
  }
  function resetAudioProgress() {
    playback.progressSeeking = false;
    const seek = document.getElementById("progressSeek");
    if (seek) seek.value = "0";
    const fill = document.getElementById("progressFill");
    if (fill) fill.style.width = "0%";
    const current3 = document.getElementById("audioTimeCurrent"), total = document.getElementById("audioTimeTotal");
    if (current3) current3.textContent = "٠:٠٠";
    if (total) total.textContent = "٠:٠٠";
  }
  function completeAudioProgress() {
    playback.progressSeeking = false;
    const scope = audioProgressScope(), span = Math.max(0, scope.end - scope.start);
    const seek = document.getElementById("progressSeek");
    if (seek) seek.value = "1000";
    const fill = document.getElementById("progressFill");
    if (fill) fill.style.width = "100%";
    const current3 = document.getElementById("audioTimeCurrent"), total = document.getElementById("audioTimeTotal");
    if (current3) current3.textContent = formatAudioTime(span);
    if (total) total.textContent = formatAudioTime(span);
  }
  function timingRowAt(seconds) {
    if (!Array.isArray(playback.activeTimingRows) || !playback.activeTimingRows.length) return null;
    const t = Number(seconds) || 0;
    let chosen = playback.activeTimingRows[0];
    for (const row of playback.activeTimingRows) {
      const start = Number(row.start_time) / 1e3, end = Number(row.end_time) / 1e3;
      if (t >= start) chosen = row;
      if (t >= start && t < end) return row;
      if (t < start) break;
    }
    return chosen;
  }
  function seekAudioProgress(value) {
    const scope = audioProgressScope(), span = Math.max(0, scope.end - scope.start);
    if (!(span > 0)) return;
    const p = Math.max(0, Math.min(1, Number(value) / 1e3)), target = scope.start + span * p;
    if (scope.surah) {
      const row = timingRowAt(target);
      if (row) {
        const a = Number(row.ayah);
        playback.activeSegment = { start: Number(row.start_time) / 1e3, end: Number(row.end_time) / 1e3 };
        if (a && a !== playback.play.current) {
          playback.play.current = a;
          playback.play.repeatAyahLeft = playback.play.repeatAyah;
          updatePlayer();
          const requestId = ++playback.playbackRequestId;
          syncPlaybackSelectionInBackground(requestId);
        }
      }
    }
    try {
      audio.currentTime = target;
    } catch (_) {
      return;
    }
    paintAudioProgress(p);
  }
  function populateReciters() {
    const q = document.getElementById("panelQari");
    q.innerHTML = RECITERS.map((r) => `<option value="${escapeHtml(r.id)}" ${r.id === playback.reciter.id ? "selected" : ""}>${escapeHtml(r.name)}</option>`).join("");
  }
  function updateReciterMarquee() {
    const label3 = document.getElementById("qariName"), wrap2 = label3.parentElement;
    if (label3.textContent !== playback.reciter.name) {
      label3.textContent = playback.reciter.name;
      wrap2.classList.remove("moving");
    }
    document.getElementById("panelQari").title = playback.reciter.name;
    requestAnimationFrame(() => {
      const distance = Math.max(0, label3.scrollWidth - wrap2.clientWidth);
      label3.style.setProperty("--qari-distance", distance + "px");
      label3.style.setProperty("--qari-duration", Math.max(12, distance / 22 + 6) + "s");
      wrap2.classList.toggle("moving", distance > 2);
    });
  }
  function openReciterSheet({ current: current3, blocked = () => null, onPick }) {
    const offline = audioOfflinePackages(), count = (id) => Object.keys(offline).filter((k) => k.startsWith(id + ":")).length;
    const rows = RECITERS.map((r) => {
      const whole = isSurahOnly(r), n = count(r.id), on = r.id === current3, why = blocked(r);
      const meta = [whole ? "السورة كاملة" : "تتبع الآيات"];
      if (n) meta.push(n === 1 ? "سورة منزّلة" : `${ar(n)} سور منزّلة`);
      if (why) meta.splice(0, meta.length, why);
      return `<button type="button" class="zl-qrow${on ? " on" : ""}" data-qari="${escapeHtml(r.id)}" aria-pressed="${on}"${why ? " disabled" : ""}><span class="zl-qmono">${escapeHtml(listenMonogram(r))}</span><span class="zl-qcopy"><b>${escapeHtml(listenReciterName(r))}</b><small><i class="zl-dot${whole ? " whole" : ""}"></i>${meta.join("، ")}</small></span>${on ? `<span class="zl-qcheck">${LISTEN_ICONS.check}</span>` : ""}</button>`;
    }).join("");
    const b = sheet("اختر القارئ", `<div class="zl-legend"><span><i class="zl-dot"></i>تتبع الآيات في المصحف</span><span><i class="zl-dot whole"></i>السورة كاملة</span></div><div class="zl-qlist">${rows}</div>`);
    b.classList.add("player-backdrop", "zl-sheet");
    b.querySelectorAll("[data-qari]").forEach((btn) => btn.onclick = () => {
      b.remove();
      onPick(btn.dataset.qari);
    });
    return b;
  }
  function openPanelReciters() {
    const ty = tayassurActive();
    openReciterSheet({ current: playback.reciter.id, blocked: (r) => ty && isSurahOnly(r) ? "غير متاح في «ما تيسّر»" : null, onPick: (id) => {
      if (id === playback.reciter.id) return;
      const q = document.getElementById("panelQari");
      q.value = id;
      q.dispatchEvent(new Event("change"));
    } });
  }
  function showPlayer(expand = true) {
    document.body.classList.add("player-on");
    document.body.classList.toggle("player-expanded", !!expand);
    populateReciters();
    updateReciterMarquee();
  }
  function collapsePlayer() {
    document.body.classList.remove("player-expanded");
  }
  function expandPlayer() {
    if (document.body.classList.contains("player-on")) document.body.classList.add("player-expanded");
  }
  function installAudioFabDrag() {
    const fab = document.getElementById("audioFab");
    let drag = null, suppressClick = false;
    fab.addEventListener("pointerdown", (e) => {
      if (drag || !e.isPrimary || e.button !== 0) return;
      const rect = fab.getBoundingClientRect();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: rect.left, top: rect.top, moved: false };
      suppressClick = false;
      fab.setPointerCapture(e.pointerId);
    });
    fab.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      drag.moved = true;
      fab.style.setProperty("--audio-fab-x", drag.left + dx + "px");
      fab.style.setProperty("--audio-fab-y", drag.top + dy + "px");
      fab.classList.add("is-positioned", "is-dragging");
      e.preventDefault();
    });
    const finish2 = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      suppressClick = drag.moved;
      drag = null;
      fab.classList.remove("is-dragging");
      if (fab.hasPointerCapture(e.pointerId)) fab.releasePointerCapture(e.pointerId);
    };
    fab.addEventListener("pointerup", finish2);
    fab.addEventListener("pointercancel", finish2);
    fab.addEventListener("lostpointercapture", finish2);
    fab.onclick = (e) => {
      if (suppressClick && e.detail !== 0) {
        suppressClick = false;
        e.preventDefault();
        return;
      }
      suppressClick = false;
      expandPlayer();
    };
  }
  function stopPlayer() {
    tayassurStop();
    playback.playbackWanted = false;
    clearTimeout(playback.audioRetryTimer);
    playback.audioRetryTimer = null;
    playback.playbackRequestId++;
    audio.pause();
    audioPreload.pause();
    playback.activeSegment = null;
    playback.activeTimingRows = null;
    playback.segmentAdvancing = false;
    playback.primedEveryAyahSrc = "";
    playback.pendingSurahBasmala = false;
    playback.basmalaFallbackTarget = null;
    delete audio.dataset.source;
    delete audio.dataset.playMode;
    audio.removeAttribute("src");
    audio.load();
    audioPreload.removeAttribute("src");
    audioPreload.load();
    document.body.classList.remove("player-on", "player-expanded", "audio-playing");
    if ("mediaSession" in navigator) {
      try {
        navigator.mediaSession.playbackState = "none";
        navigator.mediaSession.metadata = null;
      } catch (_) {
      }
    }
    resetAudioProgress();
    clearSleepTimer();
    listenPaint();
  }
  var mediaPositionStamp = 0;
  function updateMediaSessionMetadata() {
    if (!("mediaSession" in navigator) || typeof MediaMetadata !== "function") return;
    const v = verseParts(`${playback.play.surah}:${playback.play.current}`);
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: isSurahOnly() ? `سورة ${v.sname} · استماع للسورة كاملة` : `سورة ${v.sname} · الآية ${ar(shownAyah(playback.play.surah, playback.play.current))}`,
        artist: playback.reciter.name,
        album: "القرآن العظيم · زاد الخير",
        artwork: [
          { src: new URL("/icons/icon-192.png", location.origin).href, sizes: "192x192", type: "image/png" },
          { src: new URL("/icons/icon-512.png", location.origin).href, sizes: "512x512", type: "image/png" }
        ]
      });
    } catch (_) {
    }
  }
  function updateMediaSessionPosition(force = false) {
    if (!("mediaSession" in navigator) || typeof navigator.mediaSession.setPositionState !== "function") return;
    const now = Date.now();
    if (!force && now - mediaPositionStamp < 900) return;
    mediaPositionStamp = now;
    try {
      const duration = Number(audio.duration), position = Math.max(0, Math.min(Number(audio.currentTime) || 0, duration || 0));
      if (Number.isFinite(duration) && duration > 0) navigator.mediaSession.setPositionState({ duration, playbackRate: Math.max(0.1, Number(audio.playbackRate) || 1), position });
    } catch (_) {
    }
  }
  function updateMediaSessionState() {
    if (!("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.playbackState = audio.paused ? "paused" : "playing";
    } catch (_) {
    }
    updateMediaSessionPosition(true);
  }
  function installMediaSession() {
    if (!("mediaSession" in navigator)) return;
    const set = (name, fn) => {
      try {
        navigator.mediaSession.setActionHandler(name, fn);
      } catch (_) {
      }
    };
    set("play", async () => {
      try {
        await resumePlayback();
      } catch (_) {
      }
    });
    set("pause", () => {
      playback.playbackWanted = false;
      playback.playbackRequestId++;
      clearTimeout(playback.audioRetryTimer);
      playback.audioRetryTimer = null;
      audio.pause();
    });
    set("previoustrack", () => stepPlayer(-1));
    set("nexttrack", () => stepPlayer(1));
    set("seekbackward", (details) => {
      const step3 = Number(details?.seekOffset) || 10;
      try {
        audio.currentTime = Math.max(0, (audio.currentTime || 0) - step3);
      } catch (_) {
      }
    });
    set("seekforward", (details) => {
      const step3 = Number(details?.seekOffset) || 10;
      try {
        audio.currentTime = Math.min(Number.isFinite(audio.duration) ? audio.duration : Infinity, (audio.currentTime || 0) + step3);
      } catch (_) {
      }
    });
    set("seekto", (details) => {
      if (Number.isFinite(details?.seekTime)) {
        try {
          audio.currentTime = details.seekTime;
        } catch (_) {
        }
      }
    });
    set("stop", () => stopPlayer());
  }
  function syncReciterCapabilities() {
    document.getElementById("listenBtn").innerHTML = isSurahOnly() ? "<span>▶</span> استماع للسورة" : "<span>▶</span> استماع";
    document.getElementById("audioJump").setAttribute("aria-label", isSurahOnly() ? "اختيار السورة" : "اختيار السورة والآية");
    document.getElementById("audioJump").title = isSurahOnly() ? "الانتقال إلى سورة كاملة" : "الانتقال إلى سورة وآية";
    document.getElementById("audioPrev").setAttribute("aria-label", playback.queueActive ? "السورة السابقة في القائمة" : isSurahOnly() ? "السورة السابقة" : "الآية السابقة");
    document.getElementById("audioNext").setAttribute("aria-label", playback.queueActive ? "السورة التالية في القائمة" : isSurahOnly() ? "السورة التالية" : "الآية التالية");
  }
  function updatePlayer() {
    const v = verseParts(`${playback.play.surah}:${playback.play.current}`);
    document.getElementById("audioNow").innerHTML = `<span class="audio-surah-title">سورة ${escapeHtml(v.sname)}</span><span class="audio-ayah-label">${isSurahOnly() ? "استماع للسورة كاملة" : "الآية " + ar(shownAyah(playback.play.surah, playback.play.current))}</span>`;
    document.getElementById("speedBtn").textContent = (playback.play.speed === 1 ? "1.0" : String(playback.play.speed)) + "×";
    const rb = document.getElementById("repeatBtn"), labels = { off: "التكرار متوقف", one: "تكرار السورة باستمرار", all: playback.queueActive ? "تكرار قائمة التشغيل" : "تكرار المصحف" };
    rb.classList.toggle("active", playback.repeatMode !== "off");
    rb.setAttribute("aria-label", labels[playback.repeatMode]);
    rb.title = labels[playback.repeatMode];
    rb.dataset.repeat = playback.repeatMode;
    rb.setAttribute("aria-pressed", String(playback.repeatMode !== "off"));
    let badge = rb.querySelector("small");
    if (!badge) {
      badge = document.createElement("small");
      rb.appendChild(badge);
    }
    badge.textContent = playback.repeatMode === "one" ? "١" : playback.repeatMode === "all" ? "∞" : "";
    document.getElementById("queueCount").textContent = playback.playbackQueue.length ? ar(playback.playbackQueue.length) : "";
    syncQueueControls();
    updateReciterMarquee();
    syncReciterCapabilities();
    const c = document.getElementById("continuousBtn");
    if (c) {
      c.classList.toggle("active", playback.continuousMode);
      c.textContent = playback.continuousMode ? "مستمر" : "متابعة";
      c.setAttribute("aria-label", isSurahOnly() ? "متابعة التلاوة بين السور" : "استمرار التلاوة بعد الآية المحددة");
    }
    updateMediaSessionMetadata();
    if (!playback.progressSeeking) paintAudioProgress();
    listenPaint();
  }
  function syncPlay() {
    const paused = audio.paused;
    document.getElementById("panelPlay").textContent = paused ? "▶" : "Ⅱ";
    document.body.classList.toggle("audio-playing", !paused);
    updateMediaSessionState();
    listenPaint();
  }
  async function syncPlaybackSelection(requestId) {
    if (listenIsOpen()) return false;
    const whole = isSurahOnly();
    if (whole && requestId === playback.playbackRequestId) clearVerseSelection();
    const k = `${playback.play.surah}:${playback.play.current}`;
    const p = whole ? Number(reading.chapterMap.get(Number(playback.play.surah))?.pages?.[0] || 0) : await getVersePage(k);
    if (requestId !== playback.playbackRequestId) return false;
    if (p) {
      await ensurePage(p);
      if (requestId !== playback.playbackRequestId) return false;
      if (p !== reading.currentPage) {
        reading.currentPage = p;
        updatePage(true);
        prefetchAround(p).then(() => trimPageDom(p));
      }
    }
    if (whole) return true;
    const pageRoot = document.querySelector(`.page[data-page="${p || reading.currentPage}"]`);
    let matches = pageRoot ? ayahElements(k, pageRoot) : [];
    if (!matches.length) matches = ayahElements(k);
    if (!matches.length) return false;
    clearAyahHighlight();
    matches.forEach((x) => x.classList.add("selected"));
    reading.selectedKey = k;
    reading.selectedAnchor = matches[0];
    revealVerse(reading.selectedAnchor);
    return true;
  }
  function initPlayerUi() {
    window.addEventListener("resize", updateReciterMarquee);
    document.getElementById("panelQariBtn").onclick = (e) => {
      e.currentTarget.blur();
      openPanelReciters();
    };
  }

  // src/reader/riwaya-player.mjs
  var riwayaAudioData = null;
  var hafsReciter = null;
  function riwayaFilesFor(s, a, r = playback.reciter) {
    return r.riwaya && riwayaAudioData ? riwayaAyahFiles(riwayaAudioData, r.riwaya, s, a) : null;
  }
  function riwayaSurahMissing(s, r = playback.reciter) {
    return !!(r.riwaya && riwayaAudioData?.reciters[r.riwaya]?.missing?.includes(Number(s)));
  }
  var riwayaPlayerApplies = () => !location.pathname.startsWith("/quran-listen");
  function shownAyah(s, a) {
    const r = riwaya();
    return r !== "hafs" && riwayaAudioData && riwayaPlayerApplies() ? riwayaAyahNumber(riwayaAudioData, r, Number(s), Number(a)) : a;
  }
  async function applyRiwayaReciter() {
    if (!riwayaPlayerApplies()) return;
    const r = riwaya();
    const want = r === "hafs" ? null : r;
    if ((playback.reciter.riwaya || null) === want) return;
    let next;
    if (want) {
      try {
        riwayaAudioData = await loadRiwayaAudio();
      } catch (_) {
        showToast("تعذّر تحميل تلاوة الرواية");
        return;
      }
      if (riwaya() !== want) return;
      const rec = riwayaAudioData.reciters[want];
      if (!playback.reciter.riwaya) hafsReciter = playback.reciter;
      next = { id: "riwaya:" + want, name: `${rec.name} — برواية ${riwayaName(want)}`, provider: "ayah", riwaya: want };
    } else next = hafsReciter || RECITERS.find((x) => x.id === storageJsonGet(STORAGE_KEYS.qari, null)?.id) || defaultReciter();
    const wasPlaying = document.body.classList.contains("player-on") && !audio.paused;
    playback.playbackRequestId++;
    audio.pause();
    playback.riwayaRest = [];
    releaseAudioPreload();
    delete audio.dataset.source;
    delete audio.dataset.playMode;
    audio.removeAttribute("src");
    audio.load();
    playback.reciter = next;
    document.documentElement.classList.toggle("riwaya-audio", !!want);
    updateReciterMarquee();
    if (wasPlaying) syncPlay();
  }
  function initRiwayaPlayer() {
    document.addEventListener("zad:riwaya", () => applyRiwayaReciter());
    applyRiwayaReciter();
  }

  // src/reader/audio-sources.mjs
  var timedReadCache = /* @__PURE__ */ new Map();
  var mp3TimingCache = /* @__PURE__ */ new Map();
  function ayahAudioSourceId(s, r = playback.reciter) {
    if (r.riwaya) return "riwaya-" + r.riwaya;
    if (r.provider === "ayah" && r.everyAyahId) return r.everyAyahId;
    if (r.id === "Husary_128kbps" && Number(s) === 1 && r.fatihaEveryAyahId) return r.fatihaEveryAyahId;
    return "";
  }
  function audioUrl(s, a) {
    if (playback.reciter.riwaya) return (riwayaFilesFor(s, a) || [])[0] || "";
    const sourceId = ayahAudioSourceId(s);
    if (!sourceId) throw new Error("ayah provider unavailable");
    return `https://everyayah.com/data/${sourceId}/${pad3(s)}${pad3(a)}.mp3`;
  }
  function maxAyah(s) {
    return Number(reading.chapterMap.get(Number(s))?.verses_count) || ({ 1: 7, 2: 286 }[Number(s)] || 286);
  }
  function compactArabic(s) {
    return normalizeArabic(s).replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/\s+/g, "");
  }
  async function loadTimedReads() {
    if (!playback.mp3ReadsPromise) {
      playback.mp3ReadsPromise = fetch("https://mp3quran.net/api/v3/ayat_timing/reads", { cache: "force-cache" }).then((r) => {
        if (!r.ok) throw new Error("mp3quran reads");
        return r.json();
      }).then((rows) => Array.isArray(rows) ? rows : []).catch((err) => {
        playback.mp3ReadsPromise = null;
        throw err;
      });
    }
    return playback.mp3ReadsPromise;
  }
  function normalizedAudioText(value) {
    return compactArabic(String(value || "")).replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي");
  }
  function timedReadScore(row, r) {
    const n = normalizedAudioText(row?.name), rw = normalizedAudioText(row?.rewaya);
    const names = (r.timedNames || []).map(normalizedAudioText);
    if (!names.some((x) => x && (n.includes(x) || x.includes(n)))) return -Infinity;
    const rejects = (r.timedReject || []).map(normalizedAudioText).filter(Boolean);
    if (rejects.some((x) => rw.includes(x))) return -Infinity;
    const required = (r.timedRequireAny || []).map(normalizedAudioText).filter(Boolean);
    if (required.length && !required.some((x) => rw.includes(x))) return -Infinity;
    let score = 100;
    for (const x of (r.timedPrefer || []).map(normalizedAudioText).filter(Boolean)) {
      if (rw.includes(x)) score += 10;
    }
    const count = Number(row?.soar_count) || 0;
    if (count === 114) score += 8;
    else if (count > 0) score += Math.min(5, count / 30);
    return score;
  }
  async function resolveMp3Read(r = playback.reciter) {
    if (timedReadCache.has(r.id)) return timedReadCache.get(r.id);
    const rows = await loadTimedReads();
    let best = null, bestScore = -Infinity;
    for (const row of rows) {
      const score = timedReadScore(row, r);
      if (score > bestScore) {
        best = row;
        bestScore = score;
      }
    }
    const resolved = Number.isFinite(bestScore) && bestScore > -Infinity ? best : null;
    timedReadCache.set(r.id, resolved);
    return resolved;
  }
  async function getMp3Timing(s, r = playback.reciter) {
    const read = await resolveMp3Read(r);
    if (!read) throw new Error("timed reciter unavailable");
    const key = `${read.id}:${s}`;
    if (mp3TimingCache.has(key)) return { read, rows: mp3TimingCache.get(key) };
    const response = await fetch(`https://mp3quran.net/api/v3/ayat_timing?surah=${s}&read=${read.id}`, { cache: "force-cache" });
    if (!response.ok) throw new Error("mp3quran timing");
    const rows = await response.json();
    if (!Array.isArray(rows) || !rows.some((x) => Number(x.ayah) > 0)) throw new Error("invalid mp3quran timing");
    mp3TimingCache.set(key, rows);
    return { read, rows };
  }
  function normalizeTimedRows(raw2) {
    return (Array.isArray(raw2) ? raw2 : []).map((x) => {
      const verseKey = String(x?.verse_key || x?.verseKey || "");
      const ayah = Number(verseKey.split(":")[1] || x?.ayah || x?.verse_number || x?.verseNumber);
      const start = Number(x?.timestamp_from ?? x?.timestampFrom ?? x?.start_time);
      const end = Number(x?.timestamp_to ?? x?.timestampTo ?? x?.end_time);
      return { ayah, start_time: start, end_time: end };
    }).filter((x) => x.ayah > 0 && Number.isFinite(x.start_time) && Number.isFinite(x.end_time));
  }
  function isTimedProvider(r = playback.reciter) {
    return r.provider === "mp3quran-timed";
  }
  async function resolveTimedSource(s) {
    let src = "", rows = [];
    if (playback.reciter.provider === "mp3quran-timed") {
      const timed = await getMp3Timing(s);
      src = (timed.read.folder_url.endsWith("/") ? timed.read.folder_url : timed.read.folder_url + "/") + pad3(s) + ".mp3";
      rows = normalizeTimedRows(timed.rows);
    }
    return { src, rows };
  }
  function timedSourceReady(s, r = playback.reciter) {
    if (r.provider === "mp3quran-timed") {
      const read = timedReadCache.get(r.id);
      return !!read && mp3TimingCache.has(`${read.id}:${s}`);
    }
    return true;
  }
  async function resolveGaplessForCurrentSurah() {
    if (!isTimedProvider()) return null;
    const { src, rows } = await resolveTimedSource(playback.play.surah);
    const t = rows.find((x) => Number(x.ayah) === Number(playback.play.current));
    if (!src || !t) throw new Error("timed ayah missing");
    return { src, rows, t };
  }

  // src/reader/audio-playback.mjs
  function nextPlaybackRefForPriming() {
    if (playback.play.repeatAyahLeft > 1) return { s: playback.play.surah, a: playback.play.current };
    if (playback.play.current < playback.play.to) return { s: playback.play.surah, a: playback.play.current + 1 };
    if (playback.play.repeatGroupLeft > 1) return { s: playback.play.surah, a: playback.play.from };
    if (playback.continuousMode) {
      if (playback.play.current >= maxAyah(playback.play.surah) && (playback.play.repeatSurah || 1) > 1 && (playback.play.repeatSurahLeft || 1) > 1) return { s: playback.play.surah, a: 1 };
      if (playback.continuousStopRef && playback.play.surah === playback.continuousStopRef.s && playback.play.current === playback.continuousStopRef.a) return tayassurActive() ? tayassurNext() : null;
      return atSurahEnd() ? nextSurahRef() : nextAyahRef(playback.play.surah, playback.play.current);
    }
    return null;
  }
  function nextTimedSourceRef() {
    if (tayassurActive()) return tayassurNext();
    if (playback.continuousStopRef && Number(playback.play.surah) === Number(playback.continuousStopRef.s) && Number(playback.play.current) >= Number(playback.continuousStopRef.a)) return null;
    if ((playback.play.repeatSurah || 1) > 1 && (playback.play.repeatSurahLeft || 1) > 1) return null;
    return nextSurahRef();
  }
  function releaseAudioPreload() {
    playback.primedEveryAyahSrc = "";
    playback.primedTimedSurahSrc = "";
    try {
      audioPreload.pause();
      audioPreload.removeAttribute("src");
      audioPreload.load();
    } catch (_) {
    }
  }
  function primeNextEveryAyah() {
    const currentSourceId = ayahAudioSourceId(playback.play.surah);
    if (!currentSourceId || audio.dataset.playMode !== "ayah" || !document.body.classList.contains("player-on")) return;
    const n = nextPlaybackRefForPriming();
    if (!n) {
      releaseAudioPreload();
      return;
    }
    const nextSourceId = ayahAudioSourceId(n.s);
    if (!nextSourceId || nextSourceId !== currentSourceId) {
      releaseAudioPreload();
      return;
    }
    const src = audioUrl(n.s, n.a);
    if (!src || src === playback.primedEveryAyahSrc) return;
    playback.primedEveryAyahSrc = src;
    try {
      audioPreload.pause();
      audioPreload.src = src;
      audioPreload.load();
    } catch (_) {
    }
  }
  async function primeNextTimedSurah() {
    if (!playback.continuousMode || !isTimedProvider() && !isSurahOnly() || !["gapless", "surah"].includes(audio.dataset.playMode) || !document.body.classList.contains("player-on")) return;
    const next = nextTimedSourceRef();
    if (!next || playback.sleepAfterSurah) return;
    const nextSurah = next.s;
    const guard = `${playback.reciter.id}:${playback.play.surah}`;
    try {
      let src = "";
      if (playback.reciter.provider === "mp3quran-timed") {
        const timed = await getMp3Timing(nextSurah);
        src = (timed.read.folder_url.endsWith("/") ? timed.read.folder_url : timed.read.folder_url + "/") + pad3(nextSurah) + ".mp3";
      } else if (isSurahOnly()) {
        src = wholeSurahAudioUrl(nextSurah);
      }
      if (!src || guard !== `${playback.reciter.id}:${playback.play.surah}` || !playback.continuousMode || nextTimedSourceRef()?.s !== nextSurah || !document.body.classList.contains("player-on")) return;
      if (src === playback.primedTimedSurahSrc) return;
      playback.primedTimedSurahSrc = src;
      playback.primedEveryAyahSrc = "";
      audioPreload.pause();
      audioPreload.src = src;
      audioPreload.preload = "auto";
      audioPreload.load();
    } catch (_) {
    }
  }
  function playbackSourceRef(mode = audio.dataset.playMode) {
    return mode === "gapless" || mode === "surah" ? `${playback.reciter.id}:${playback.play.surah}` : `${playback.reciter.id}:${playback.play.surah}:${playback.play.current}`;
  }
  function loadedAudioMatchesPlay() {
    const mode = audio.dataset.playMode;
    if (!audio.src || !audio.dataset.source || !mode || audio.dataset.ref !== playbackSourceRef(mode)) return false;
    if (mode === "gapless") return Array.isArray(playback.activeTimingRows) && Number(playback.activeTimingSurah) === Number(playback.play.surah);
    return true;
  }
  async function resumePlayback() {
    playback.playbackWanted = true;
    playback.audioRetryCount = 0;
    if (await tayassurRetryPending()) return;
    if (playback.queueActive && audio.ended && atSurahEnd() && !nextSurahRef()) {
      await playQueueEntry(0);
      return;
    }
    if (playback.activeSegment && audio.currentTime >= playback.activeSegment.end - 0.08) await playCurrent(false);
    else if (loadedAudioMatchesPlay() && !audio.ended && !audio.error) {
      try {
        await audio.play();
      } catch (_) {
        await reloadAtPosition();
      }
    } else if (audio.error && audio.dataset.source) await reloadAtPosition();
    else await playCurrent(false);
  }
  function reloadAtPosition() {
    const at = Number(audio.currentTime) || 0;
    delete audio.dataset.source;
    playback.resumeAt = at > 0 ? { ref: playbackSourceRef(audio.dataset.playMode), at } : 0;
    return playCurrent(false);
  }
  function syncPlaybackSelectionInBackground(requestId) {
    Promise.resolve(syncPlaybackSelection(requestId)).catch((err) => console.error("selection sync", err));
  }
  function shouldPlaySurahBasmala(surah, ayah) {
    return playback.pendingSurahBasmala && Number(ayah) === 1 && Number(surah) !== 1 && Number(surah) !== 9;
  }
  function clearSurahBasmalaPrelude() {
    playback.pendingSurahBasmala = false;
    playback.basmalaFallbackTarget = null;
  }
  async function playEveryAyahBasmalaPrelude(requestId, keepExpanded) {
    if (requestId !== playback.playbackRequestId || playback.reciter.provider !== "ayah" || !playback.reciter.everyAyahId || !playback.reciter.ayahBasmalaPrelude) return false;
    const target = { s: playback.play.surah, a: playback.play.current };
    playback.basmalaFallbackTarget = target;
    const src = `https://everyayah.com/data/${playback.reciter.everyAyahId}/001001.mp3`;
    playback.activeSegment = null;
    playback.activeTimingRows = null;
    audio.dataset.playMode = "basmala";
    audio.dataset.ref = playbackSourceRef();
    audio.title = "البسملة قبل بداية السورة";
    if (audio.dataset.source !== src) {
      audio.pause();
      audio.dataset.source = src;
      audio.src = src;
      audio.preload = "auto";
    } else {
      try {
        audio.currentTime = 0;
      } catch (_) {
      }
    }
    audio.playbackRate = playback.play.speed;
    updatePlayer();
    showPlayer(keepExpanded);
    if (checkSleepTimer() || requestId !== playback.playbackRequestId) return;
    await audio.play();
    if (requestId === playback.playbackRequestId) syncPlay();
    return true;
  }
  function linearTimedNextRef() {
    if (!playback.activeTimingRows || playback.play.repeatAyahLeft > 1) return null;
    if (playback.play.current < playback.play.to) return { s: playback.play.surah, a: playback.play.current + 1 };
    if (playback.play.repeatGroupLeft > 1) return null;
    if (playback.continuousMode) {
      if (playback.play.current >= maxAyah(playback.play.surah) && (playback.play.repeatSurah || 1) > 1 && (playback.play.repeatSurahLeft || 1) > 1) return { s: playback.play.surah, a: 1 };
      if (playback.continuousStopRef && playback.play.surah === playback.continuousStopRef.s && playback.play.current === playback.continuousStopRef.a) return null;
      const n = nextAyahRef(playback.play.surah, playback.play.current);
      if (n && n.s === playback.play.surah) return n;
    }
    return null;
  }
  function isFinalQuranAyah() {
    return Number(playback.play.surah) === 114 && Number(playback.play.current) === Number(maxAyah(114));
  }
  function advanceTimedSegmentWithoutPause() {
    const n = linearTimedNextRef();
    if (!n) return false;
    const t = playback.activeTimingRows.find((x) => Number(x.ayah) === n.a);
    if (!t) return false;
    if (n.s === playback.play.surah && n.a === 1 && playback.play.current >= maxAyah(playback.play.surah) && (playback.play.repeatSurahLeft || 1) > 1) playback.play.repeatSurahLeft--;
    playback.play.current = n.a;
    playback.play.repeatAyahLeft = playback.play.repeatAyah;
    playback.activeSegment = { start: Number(t.start_time) / 1e3, end: Number(t.end_time) / 1e3 };
    updatePlayer();
    const requestId = ++playback.playbackRequestId;
    syncPlaybackSelectionInBackground(requestId);
    return true;
  }
  function takeResumeAt(start, end) {
    const r = playback.resumeAt;
    playback.resumeAt = 0;
    if (!r || r.ref !== playbackSourceRef(audio.dataset.playMode)) return null;
    return r.at > start && r.at < end ? r.at : null;
  }
  function handleAudioFailure(error, requestId) {
    if (!playback.playbackWanted || requestId !== playback.playbackRequestId) return;
    const key = `${playback.reciter.id}:${playback.play.surah}:${playback.play.current}`;
    if (key !== playback.audioRetryKey) {
      playback.audioRetryKey = key;
      playback.audioRetryCount = 0;
    }
    if (Date.now() - (playback.lastPlayingAt || 0) > 3e4) playback.audioRetryCount = 0;
    const retryable = error?.name !== "NotAllowedError" && error?.name !== "NotSupportedError";
    if (retryable && playback.audioRetryCount < 2) {
      if (playback.audioRetryTimer) return;
      const delay = 1e3 * ++playback.audioRetryCount;
      showToast("انقطع تحميل التلاوة؛ جارٍ إعادة المحاولة…");
      playback.audioRetryTimer = setTimeout(() => {
        playback.audioRetryTimer = null;
        if (requestId !== playback.playbackRequestId || checkSleepTimer()) return;
        reloadAtPosition();
      }, delay);
    } else {
      showToast(error?.name === "NotAllowedError" ? "اضغط تشغيل لمتابعة التلاوة" : navigator.onLine ? "تعذّر تحميل التلاوة. اضغط تشغيل للمحاولة مجدداً" : AUDIO_OFFLINE_UNAVAILABLE);
      syncPlay();
    }
  }
  async function playCurrent(expand = false) {
    playback.playbackWanted = true;
    clearTimeout(playback.audioRetryTimer);
    playback.audioRetryTimer = null;
    const requestId = ++playback.playbackRequestId;
    if (!navigator.onLine && !await ensureOfflinePlaybackReciter(playback.play.surah)) return false;
    if (requestId !== playback.playbackRequestId) return;
    if (isSurahOnly()) normalizeWholeSurahPlayback();
    const keepExpanded = expand || document.body.classList.contains("player-expanded");
    resetAudioProgress();
    updatePlayer();
    showPlayer(keepExpanded);
    syncPlaybackSelectionInBackground(requestId);
    try {
      if (isSurahOnly()) {
        const src = wholeSurahAudioUrl(playback.play.surah);
        playback.activeSegment = null;
        playback.activeTimingRows = null;
        audio.dataset.playMode = "surah";
        audio.dataset.ref = playbackSourceRef();
        if (audio.dataset.source !== src) {
          audio.src = src;
          audio.dataset.source = src;
          audio.preload = "auto";
          audio.load();
          await mediaReady();
          if (requestId !== playback.playbackRequestId) return;
        }
        audio.currentTime = takeResumeAt(0, Infinity) || 0;
        audio.playbackRate = playback.play.speed;
        if (checkSleepTimer() || requestId !== playback.playbackRequestId) return;
        await audio.play();
        if (requestId === playback.playbackRequestId) {
          syncPlay();
          primeNextTimedSurah();
        }
        return;
      }
      const ayahSourceId = ayahAudioSourceId(playback.play.surah);
      if (ayahSourceId) {
        if (shouldPlaySurahBasmala(playback.play.surah, playback.play.current)) {
          const handled = await playEveryAyahBasmalaPrelude(requestId, keepExpanded);
          if (requestId !== playback.playbackRequestId) return;
          if (handled) return;
          clearSurahBasmalaPrelude();
        }
        playback.activeSegment = null;
        playback.activeTimingRows = null;
        if (playback.reciter.riwaya) {
          if (riwayaSurahMissing(playback.play.surah)) {
            playback.playbackWanted = false;
            syncPlay();
            showToast(`تلاوة هذه السورة غير متوفرة برواية ${riwayaName(playback.reciter.riwaya)}`);
            return;
          }
          let files = riwayaFilesFor(playback.play.surah, playback.play.current) || [];
          if (!files.length) {
            const alone = playback.play.from === playback.play.current && playback.play.to === playback.play.current;
            const prev = playback.play.current > 1 ? (riwayaFilesFor(playback.play.surah, playback.play.current - 1) || []).slice(-1) : [];
            if (alone && prev.length) files = prev;
            else {
              if (alone) showToast(`البسملة ليست آية في عدّ رواية ${riwayaName(playback.reciter.riwaya)}`);
              await finishCurrentAyah();
              return;
            }
          }
          playback.riwayaRest = files.slice(1);
          playback.riwayaFirst = files[0];
        } else playback.riwayaRest = [];
        audio.dataset.playMode = "ayah";
        audio.dataset.ref = playbackSourceRef();
        const src = playback.reciter.riwaya ? playback.riwayaFirst : audioUrl(playback.play.surah, playback.play.current);
        if (audio.dataset.source !== src) {
          audio.dataset.source = src;
          audio.src = src;
          audio.preload = "auto";
        } else {
          try {
            audio.currentTime = 0;
          } catch (_) {
          }
        }
        audio.playbackRate = playback.play.speed;
        if (checkSleepTimer() || requestId !== playback.playbackRequestId) return;
        await audio.play();
        if (requestId !== playback.playbackRequestId) return;
        syncPlay();
        primeNextEveryAyah();
        return;
      }
      if (isTimedProvider()) {
        if (playback.activeTimingRows && playback.activeTimingSurah !== playback.play.surah) {
          playback.activeSegment = null;
          playback.activeTimingRows = null;
          if (!audio.paused) audio.pause();
        }
        const { src, rows, t } = await resolveGaplessForCurrentSurah();
        if (requestId !== playback.playbackRequestId) return;
        playback.activeTimingRows = rows;
        playback.activeTimingSurah = playback.play.surah;
        playback.activeSegment = { start: Number(t.start_time) / 1e3, end: Number(t.end_time) / 1e3 };
        audio.dataset.playMode = "gapless";
        audio.dataset.ref = playbackSourceRef();
        if (audio.dataset.source !== src) {
          audio.src = src;
          audio.dataset.source = src;
          audio.preload = "auto";
          audio.load();
          await mediaReady();
          if (requestId !== playback.playbackRequestId) return;
        }
        if (shouldPlaySurahBasmala(playback.play.surah, playback.play.current)) {
          audio.currentTime = 0;
          clearSurahBasmalaPrelude();
        } else {
          playback.pendingSurahBasmala = false;
          audio.currentTime = takeResumeAt(playback.activeSegment.start, playback.activeSegment.end) ?? playback.activeSegment.start;
        }
        audio.playbackRate = playback.play.speed;
        if (checkSleepTimer() || requestId !== playback.playbackRequestId) return;
        await audio.play();
        if (requestId === playback.playbackRequestId) {
          syncPlay();
          primeNextTimedSurah();
        }
        return;
      }
      throw new Error("unknown reciter provider");
    } catch (e) {
      if (requestId !== playback.playbackRequestId) return;
      console.error(e);
      playback.activeSegment = null;
      playback.activeTimingRows = null;
      handleAudioFailure(e, requestId);
    }
  }
  async function startSelected() {
    if (!reading.selectedKey) {
      showToast("اختر آية أولًا");
      return;
    }
    const v = verseParts(reading.selectedKey);
    detachQueue();
    playback.pendingSurahBasmala = false;
    playback.basmalaFallbackTarget = null;
    playback.continuousStopRef = null;
    playback.play = { surah: v.s, from: v.a, to: v.a, current: v.a, repeatAyah: 1, repeatAyahLeft: 1, repeatGroup: 1, repeatGroupLeft: 1, repeatSurah: 1, repeatSurahLeft: 1, speed: 1 };
    await playCurrent(true);
  }
  function previousAyahRef(s, a) {
    s = Number(s);
    a = Number(a);
    if (a > 1) return { s, a: a - 1 };
    if (s > 1) return { s: s - 1, a: maxAyah(s - 1) };
    return null;
  }
  function nextAyahRef(s, a) {
    s = Number(s);
    a = Number(a);
    if (a < maxAyah(s)) return { s, a: a + 1 };
    if (s < 114) return { s: s + 1, a: 1 };
    return null;
  }
  async function movePlayerTo(ref2) {
    if (!ref2) return;
    playback.continuousStopRef = null;
    const changedSurah = ref2.s !== playback.play.surah;
    if (changedSurah) detachQueue();
    playback.pendingSurahBasmala = false;
    playback.basmalaFallbackTarget = null;
    playback.play.surah = ref2.s;
    playback.play.current = ref2.a;
    playback.play.repeatAyahLeft = playback.play.repeatAyah;
    if (changedSurah) {
      playback.play.from = ref2.a;
      playback.play.to = ref2.a;
      playback.play.repeatGroupLeft = playback.play.repeatGroup;
    }
    await playCurrent(false);
  }
  async function stepPlayer(direction) {
    if (tayassurActive()) {
      await tayassurPlay(tayassur.i + direction);
      return;
    }
    if (seqActive()) {
      const L = playback.seqList;
      let i = L.indexOf(Number(playback.play.surah)) + direction;
      if (playback.repeatMode === "all") i = (i + L.length) % L.length;
      if (i < 0 || i >= L.length) {
        const w = playback.seqKind === "d" ? "المنزّلة" : "المفضلة";
        showToast(direction > 0 ? `هذه آخر سورة في ${w}` : `هذه أول سورة في ${w}`);
        return;
      }
      playback.play.surah = L[i];
      playback.play.current = playback.play.from = playback.play.to = 1;
      playback.pendingSurahBasmala = L[i] !== 1 && L[i] !== 9;
      await playCurrent(false);
      return;
    }
    if (playback.queueActive) {
      let index = playback.queueIndex + direction;
      if (playback.repeatMode === "all") index = (index + playback.playbackQueue.length) % playback.playbackQueue.length;
      if (index < 0 || index >= playback.playbackQueue.length) {
        showToast(direction > 0 ? "هذه آخر سورة في القائمة" : "هذه أول سورة في القائمة");
        return;
      }
      await playQueueEntry(index);
      return;
    }
    if (isSurahOnly()) {
      let s = playback.play.surah + direction;
      if (playback.repeatMode === "all") s = (s + 113) % 114 + 1;
      if (s < 1 || s > 114) {
        showToast("وصلت إلى نهاية المصحف في هذا الاتجاه");
        return;
      }
      playback.play.surah = s;
      await playCurrent(false);
      return;
    }
    await movePlayerTo(direction > 0 ? nextAyahRef(playback.play.surah, playback.play.current) : previousAyahRef(playback.play.surah, playback.play.current));
  }
  var speeds = [0.75, 1, 1.25, 1.5, 2];
  function initAudioPlayback() {
    document.getElementById("listenBtn").onclick = startSelected;
    installAudioFabDrag();
    document.getElementById("collapsePlayer").onclick = collapsePlayer;
    document.getElementById("stopPlayer").onclick = stopPlayer;
    document.getElementById("panelPlay").onclick = async () => {
      if (audio.paused) await resumePlayback();
      else {
        playback.playbackWanted = false;
        playback.playbackRequestId++;
        clearTimeout(playback.audioRetryTimer);
        playback.audioRetryTimer = null;
        audio.pause();
      }
      syncPlay();
    };
    document.getElementById("audioPrev").onclick = () => stepPlayer(-1);
    document.getElementById("audioNext").onclick = () => stepPlayer(1);
    document.getElementById("continuousBtn").onclick = () => {
      playback.continuousMode = !playback.continuousMode;
      playback.repeatMode = "off";
      detachQueue();
      playback.continuousStopRef = null;
      storageSet(STORAGE_KEYS.continuous, playback.continuousMode ? "1" : "0");
      playback.play.repeatAyah = 1;
      playback.play.repeatAyahLeft = 1;
      playback.play.repeatSurah = 1;
      playback.play.repeatSurahLeft = 1;
      updatePlayer();
      primeNextEveryAyah();
      if (playback.continuousMode) primeNextTimedSurah();
      showToast(isSurahOnly() ? playback.continuousMode ? "ستتابع التلاوة حسب ترتيب السور" : "ستتوقف التلاوة عند نهاية السورة" : playback.continuousMode ? "ستستمر التلاوة بعد الآية المحددة" : "ستتوقف التلاوة عند نهاية التحديد");
    };
    document.getElementById("panelQari").onchange = async (e) => {
      playback.reciter = RECITERS.find((r) => r.id === e.target.value) || defaultReciter();
      playback.playbackRequestId++;
      audio.pause();
      playback.activeSegment = null;
      playback.activeTimingRows = null;
      releaseAudioPreload();
      playback.pendingSurahBasmala = false;
      playback.basmalaFallbackTarget = null;
      delete audio.dataset.source;
      delete audio.dataset.playMode;
      audio.removeAttribute("src");
      audio.load();
      storageJsonSet(STORAGE_KEYS.qari, playback.reciter);
      updatePlayer();
      if (document.body.classList.contains("player-on")) await playCurrent(false);
    };
    document.getElementById("speedBtn").onclick = () => {
      let i = speeds.indexOf(playback.play.speed);
      playback.play.speed = speeds[(i + 1) % speeds.length];
      audio.playbackRate = playback.play.speed;
      updatePlayer();
    };
    document.getElementById("repeatBtn").onclick = () => {
      playback.repeatMode = playback.repeatMode === "off" ? "one" : playback.repeatMode === "one" ? "all" : "off";
      if (playback.repeatMode !== "off") {
        playback.continuousMode = true;
        storageSet(STORAGE_KEYS.continuous, "1");
        playback.continuousStopRef = null;
        playback.play.repeatAyah = playback.play.repeatAyahLeft = playback.play.repeatGroup = playback.play.repeatGroupLeft = playback.play.repeatSurah = playback.play.repeatSurahLeft = 1;
      }
      updatePlayer();
      primeNextEveryAyah();
      primeNextTimedSurah();
      showToast(playback.repeatMode === "one" ? "ستتكرر السورة حتى تلغي التكرار" : playback.repeatMode === "all" ? playback.queueActive ? "ستتكرر قائمة التشغيل كاملة" : "ستستمر التلاوة حسب ترتيب المصحف وتعود إلى أوله بعد سورة الناس" : "أُلغي التكرار");
    };
  }

  // src/reader/gestures.mjs
  var LONG_PRESS_MS = 520;
  var DOUBLE_TAP_MS = 350;
  var MOVE_TOLERANCE = 10;
  var listeners3 = { tap: [], doubleTap: [], longPress: [] };
  function onGesture(type, fn) {
    if (!listeners3[type]) throw new Error("unknown gesture " + type);
    listeners3[type].push(fn);
  }
  function emit(type, detail) {
    for (const fn of listeners3[type]) fn(detail);
  }
  function bindGestures(root) {
    let start = null, moved = false, longTriggered = false, longTimer = null, lastTap = null;
    const hit = (e, point) => {
      const at = ayahAt(e.target);
      return at && { ...at, point, event: e };
    };
    root.addEventListener("pointerdown", (e) => {
      const at = hit(e, { x: e.clientX, y: e.clientY });
      clearTimeout(longTimer);
      moved = false;
      longTriggered = false;
      start = at && at.point;
      if (!at) return;
      longTimer = setTimeout(() => {
        if (moved) return;
        longTriggered = true;
        emit("longPress", at);
      }, LONG_PRESS_MS);
    });
    root.addEventListener("pointermove", (e) => {
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > MOVE_TOLERANCE) {
        moved = true;
        clearTimeout(longTimer);
      }
    });
    root.addEventListener("pointerup", () => clearTimeout(longTimer));
    root.addEventListener("pointercancel", () => clearTimeout(longTimer));
    root.addEventListener("click", (e) => {
      if (moved || longTriggered) return;
      const at = hit(e, { x: e.clientX, y: e.clientY });
      if (!at) return;
      const now = Date.now();
      if (listeners3.doubleTap.length && lastTap && lastTap.ayah === at.ayah && now - lastTap.at < DOUBLE_TAP_MS) {
        lastTap = null;
        emit("doubleTap", at);
        return;
      }
      lastTap = { ayah: at.ayah, at: now };
      emit("tap", at);
    });
  }

  // src/reader/recite.mjs
  var KEY4 = "zad:recite";
  var state = { on: false, all: false, flip: /* @__PURE__ */ new Set(), scope: null };
  var visible = (key) => state.scope && !state.scope.has(key) || state.all !== state.flip.has(key);
  function save2() {
    try {
      if (state.on) sessionStorage.setItem(KEY4, JSON.stringify({ all: state.all, flip: [...state.flip], scope: state.scope ? [...state.scope] : null }));
      else sessionStorage.removeItem(KEY4);
    } catch {
    }
  }
  function restore() {
    try {
      const v = JSON.parse(sessionStorage.getItem(KEY4) || "null");
      if (!v) return;
      state.on = true;
      state.all = !!v.all;
      state.flip = new Set(Array.isArray(v.flip) ? v.flip : []);
      state.scope = Array.isArray(v.scope) ? new Set(v.scope) : null;
    } catch {
    }
  }
  var reciteOn = () => state.on;
  var EYE = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2 12C2 12 5.5 5 12 5C18.5 5 22 12 22 12C22 12 18.5 19 12 19C5.5 19 2 12 2 12Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.6"/><path class="rc-slash" d="M3 3L21 21" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  addPageLayer("recite", (root) => {
    const foot = root.querySelector(".page-footer");
    if (foot && !foot.querySelector(".rc-eye"))
      foot.insertAdjacentHTML("beforeend", `<button type="button" class="rc-eye">${EYE}</button>`);
    const eye = foot?.querySelector(".rc-eye");
    if (eye) {
      eye.setAttribute("aria-pressed", String(state.on));
      eye.setAttribute("aria-label", state.on ? "إنهاء التسميع" : "التسميع: إخفاء الآيات");
    }
    for (const w of root.querySelectorAll("[data-gi][data-ayah]"))
      w.classList.toggle("rc-shown", state.on && visible(w.dataset.ayah));
  });
  function render2() {
    document.documentElement.dataset.recite = state.on ? "on" : "off";
    document.getElementById("reciteBtn")?.setAttribute("aria-pressed", String(state.on));
    refreshPageLayer("recite");
    save2();
  }
  function startRecite(keys = null) {
    state.on = true;
    state.all = false;
    state.flip.clear();
    state.scope = Array.isArray(keys) && keys.length ? new Set(keys) : null;
    render2();
  }
  function endRecite() {
    state.on = false;
    state.all = false;
    state.flip.clear();
    state.scope = null;
    render2();
  }
  function toggleRecitedAyah(key) {
    if (!state.on || !key) return;
    if (state.flip.has(key)) state.flip.delete(key);
    else state.flip.add(key);
    render2();
  }
  var toggleRecite = () => state.on ? endRecite() : startRecite();
  var reciteCovers = (key) => state.on && (!state.scope || state.scope.has(key));
  function initRecite() {
    restore();
    document.getElementById("reciteBtn")?.addEventListener("click", toggleRecite);
    document.addEventListener("click", (e) => {
      if (!e.target.closest?.(".rc-eye")) return;
      e.stopPropagation();
      e.preventDefault();
      toggleRecite();
    }, true);
    render2();
  }

  // src/reader/scroll-view.mjs
  var KEY5 = "zad:view";
  var READ_AT = 0.35;
  var hooks = { onPage() {
  } };
  var raf = 0;
  var settling = 0;
  var recheck = 0;
  var isScrollView = () => document.documentElement.dataset.view === "scroll";
  var SHAPE = 1.42;
  var CHROME_PX = 113;
  function sizePages() {
    const w = Math.min(innerWidth * 0.992, 780);
    const h = Math.max(Math.round(track.clientHeight || innerHeight), Math.round(w * SHAPE + CHROME_PX));
    track.style.setProperty("--vpage-h", h + "px");
  }
  var pageHeight = () => track.querySelector(".page")?.offsetHeight || innerHeight;
  var pageAt = (y) => Math.max(1, Math.min(TOTAL_PAGES, Math.floor(y / pageHeight()) + 1));
  function showPage(p, animate = true) {
    const top = (p - 1) * pageHeight();
    const near = Math.abs(track.scrollTop - top) <= pageHeight() * 1.5;
    settling = performance.now() + (animate && near ? 700 : 120);
    track.scrollTo({ top, behavior: animate && near ? "smooth" : "auto" });
  }
  function onScroll() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (!isScrollView()) return;
      const top = track.scrollTop, h = track.clientHeight;
      const first = pageAt(top), last = pageAt(top + h - 1);
      for (let p2 = Math.max(1, first - 1); p2 <= Math.min(TOTAL_PAGES, last + 1); p2++) ensurePage(p2).catch(() => {
      });
      const p = pageAt(top + h * READ_AT);
      if (p === reading.currentPage) return;
      const wait = settling - performance.now();
      if (wait > 0) {
        clearTimeout(recheck);
        recheck = setTimeout(onScroll, wait + 16);
        return;
      }
      hooks.onPage(p);
      prefetchAround(p).then(() => trimPageDom(p));
    });
  }
  var refit = () => requestAnimationFrame(() => loadedPages().forEach((root) => fitPage(Number(root.dataset.page))));
  function onResize() {
    if (!isScrollView()) return;
    const h = pageHeight(), at = track.scrollTop / h;
    sizePages();
    settling = performance.now() + 200;
    track.scrollTop = at * pageHeight();
    onScroll();
  }
  function apply(on, { keepPage = true } = {}) {
    const p = reading.currentPage;
    if (on) sizePages();
    document.documentElement.dataset.view = on ? "scroll" : "pages";
    const sw = document.getElementById("viewBtn");
    if (sw) sw.setAttribute("aria-pressed", String(on));
    refit();
    if (keepPage) hooks.reposition?.(p);
  }
  function setScrollView(on, { remember = true } = {}) {
    if (remember) storageSet(KEY5, on ? "scroll" : "pages");
    apply(on);
  }
  function initScrollView(h) {
    hooks = { ...hooks, ...h };
    apply(storageGet(KEY5, "pages") === "scroll", { keepPage: false });
    track.addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onResize, { passive: true });
    const sw = document.getElementById("viewBtn");
    if (sw) sw.onclick = () => setScrollView(!isScrollView());
  }

  // src/reader/uthmani.mjs
  var UTHMANI_BASE = "/data/quran-uthmani/";
  var uthmaniSurahs = /* @__PURE__ */ new Map();
  var uthmaniReady = /* @__PURE__ */ new Map();
  function uthmaniLoad(s) {
    s = Number(s);
    if (!Number.isInteger(s) || s < 1 || s > 114) return Promise.resolve(null);
    if (!uthmaniSurahs.has(s)) {
      const job2 = fetch(`${UTHMANI_BASE}${pad3(s)}.json`, { cache: "force-cache" }).then((response) => response.ok ? response.json() : null).then((data) => Array.isArray(data?.verses) ? data.verses : null).catch(() => null).then((verses) => {
        if (verses) uthmaniReady.set(s, verses);
        else uthmaniSurahs.delete(s);
        return verses;
      });
      uthmaniSurahs.set(s, job2);
    }
    return uthmaniSurahs.get(s);
  }
  function uthmaniPick(verses, s, a) {
    const text = verses?.[a - 1];
    if (!text) return null;
    if (a !== 1 || s === 1 || s === 9) return text;
    const words = text.split(" ");
    return words[0].replace(/[ً-ْ]/g, "") === "بسم" ? words.slice(4).join(" ") : text;
  }
  function uthmaniVerseNow(k) {
    const v = verseParts(k);
    return uthmaniPick(uthmaniReady.get(v.s), v.s, v.a);
  }
  async function uthmaniVerse(k) {
    const v = verseParts(k);
    return uthmaniPick(await uthmaniLoad(v.s), v.s, v.a);
  }
  function cleanSimpleQuranText(text) {
    return String(text || "").replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/\s*#1969\b/g, " ۩").replace(/\s{2,}/g, " ").trim();
  }

  // src/reader/reading-tools.mjs
  function clearVerseContext() {
    const context = document.getElementById("readerContext");
    if (!context) return;
    clearTimeout(context._t);
    context.classList.remove("show");
    context.replaceChildren();
    context.removeAttribute("title");
  }
  function showVerseContext(v) {
    const context = document.getElementById("readerContext");
    if (!context) return;
    clearTimeout(context._t);
    const shown = shownAyah(v.s, v.a);
    context.innerHTML = `<span class="context-surah">سورة ${escapeHtml(v.sname)}</span> <span class="context-ayah">الآية ${ar(shown)}</span>`;
    context.title = `سورة ${v.sname} · الآية ${ar(shown)}`;
    context.classList.add("show");
    showToolsFor(5400);
    context._t = setTimeout(clearVerseContext, 5e3);
  }
  function clearVerseSelection() {
    closeGharibPop();
    clearVerseContext();
    clearAyahHighlight();
    reading.selectedKey = null;
    reading.selectedAnchor = null;
    pendingReveal = null;
    closeMenu();
  }
  function placeReaderToolbar(anchor = null, point = null) {
    const toolbar = document.querySelector(".bottom"), header = document.querySelector(".topbar");
    document.body.classList.remove("reader-tools-top");
    if (!toolbar || !header) return;
    const rect = anchor?.getBoundingClientRect();
    const target = point || (rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null);
    if (!target) return;
    const bounds = toolbar.getBoundingClientRect(), bottomTop = toolbar.offsetTop;
    const top = header.offsetTop + header.offsetHeight + 4;
    const overlaps = target.x >= bounds.left - 8 && target.x <= bounds.right + 8 && target.y >= bottomTop - 8 && target.y <= bottomTop + toolbar.offsetHeight + 8;
    if (overlaps && target.y > top + toolbar.offsetHeight + 8) {
      toolbar.style.setProperty("--reader-tools-top", top + "px");
      document.body.classList.add("reader-tools-top");
    }
  }
  var pendingReveal = null;
  function revealVerse(anchor) {
    pendingReveal = anchor || null;
    applyPendingReveal();
  }
  function afterPageFit(root) {
    if (pendingReveal && root.contains(pendingReveal)) applyPendingReveal();
  }
  function applyPendingReveal() {
    const anchor = pendingReveal;
    if (!anchor?.isConnected) {
      pendingReveal = null;
      return;
    }
    const stage = anchor.closest(".page-stage");
    if (!stage || !stage.classList.contains("scrolls")) return;
    pendingReveal = null;
    const header = document.querySelector(".topbar");
    const view = stage.getBoundingClientRect(), verse = anchor.getBoundingClientRect();
    const visibleTop = Math.max(view.top, header ? header.getBoundingClientRect().bottom : view.top);
    const visibleBottom = view.bottom - (document.querySelector(".bottom")?.offsetHeight || 0);
    if (verse.top >= visibleTop && verse.bottom <= visibleBottom) return;
    let start = verse.top, line = anchor.closest(".line");
    for (let i = 0; i < 2 && (line = line?.previousElementSibling); i++) {
      if (!line.querySelector(".surah-line,.bismillah-line")) break;
      start = line.getBoundingClientRect().top;
    }
    const room = visibleBottom - visibleTop;
    stage.scrollTop += start < verse.top && verse.bottom - start + 8 <= room ? start - visibleTop - 4 : verse.top - visibleTop - room / 3;
    if (reading.selectedAnchor === anchor) placeReaderToolbar(anchor);
  }
  function selectVerse(k, anchor, force = false, point = null) {
    if (!force && reading.selectedKey === k) {
      clearVerseSelection();
      hideTools();
      return false;
    }
    reading.selectedKey = k;
    reading.selectedAnchor = anchor || reading.selectedAnchor;
    uthmaniLoad(verseParts(k).s);
    clearAyahHighlight();
    highlightAyah(k);
    if (point) pendingReveal = null;
    else revealVerse(reading.selectedAnchor);
    placeReaderToolbar(reading.selectedAnchor, point);
    const v = verseParts(k);
    showVerseContext(v);
    return true;
  }
  function clearWordPick() {
    document.querySelectorAll(".word-picked").forEach((e) => e.classList.remove("word-picked"));
  }
  function pickWord(ayah, anchor, gi, point) {
    selectVerse(ayah, anchor, true, point);
    const el3 = wordElement(pageOfElement(anchor), gi) || anchor?.closest?.("[data-gi]");
    if (!el3) return;
    if (el3.classList.contains("word")) {
      ensureGoldFilter();
      el3.dataset.ink = el3.textContent;
    }
    el3.classList.add("word-picked");
  }
  function ensureGoldFilter() {
    if (document.getElementById("zk-gold")) return;
    const box = document.createElement("div");
    box.setAttribute("aria-hidden", "true");
    box.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
    box.innerHTML = `<svg width="0" height="0"><filter id="zk-gold" color-interpolation-filters="sRGB"><feFlood flood-color="#C59A4A"/><feComposite in2="SourceAlpha" operator="in"/></filter><filter id="zk-gold-d" color-interpolation-filters="sRGB"><feFlood flood-color="#E4C980"/><feComposite in2="SourceAlpha" operator="in"/></filter></svg>`;
    document.body.appendChild(box);
  }
  function pageOfElement(el3) {
    return Number(el3?.closest?.(".page")?.dataset.page) || reading.currentPage;
  }
  function wordElement(page, gi) {
    return document.querySelector(`.page[data-page="${page}"] [data-gi="${gi}"]`);
  }
  function openWordCard(gi, anchor, section, extra = {}) {
    closeMenu();
    if (offlineBlocked("base")) {
      explainBlocked("base");
      return;
    }
    return openCard({ page: pageOfElement(anchor), gi, riwaya: riwaya(), ...extra }, {
      section,
      toast: showToast,
      onNavigate: (page, g2) => go(page).then(() => {
        const el3 = wordElement(page, g2), at = el3 && ayahAt(el3);
        if (at) selectVerse(at.ayah, at.anchor, true);
      })
    });
  }
  function openMarkerCard(end, ayah) {
    const page = pageOfElement(end);
    if (end.dataset.head != null) {
      const nr = Number(end.dataset.nr || 0), nh = Number(end.dataset.nh || 0);
      openWordCard(Number(end.dataset.head), end, "ayah-count", { marker: { nr, nh, ty: end.dataset.ty || "" } });
      return true;
    }
    const a = Number(String(ayah).split(":")[1]), root = end.closest(".page");
    const words = root ? [...root.querySelectorAll(`[data-ayah="${ayah}"] [data-gi],[data-ayah="${ayah}"][data-gi]`)] : [];
    if (!words.length || !a) return false;
    openWordCard(Number(words[words.length - 1].dataset.gi), end, "ayah-count", { marker: { nr: a, nh: a, ty: "" } });
    return true;
  }
  function openAyahCard() {
    const page = reading.currentPage, root = document.querySelector(`.page[data-page="${page}"]`);
    const el3 = reading.selectedKey ? root?.querySelector(`[data-ayah="${reading.selectedKey}"][data-gi]`) : root?.querySelector("[data-gi]");
    if (!el3) return openTafsir();
    return openWordCard(Number(el3.dataset.gi), el3, "tafsir");
  }
  async function markMeta(gi, anchor) {
    const page = pageOfElement(anchor), el3 = wordElement(page, gi) || anchor, at = el3 && ayahAt(el3);
    return { p: page, k: at?.ayah || reading.selectedKey || "", w: await wordText(page, gi).catch(() => "") };
  }
  function openHighlightPicker(gi, anchor) {
    const cur = markOf(gi)?.c || 0;
    menu.classList.remove("word");
    menu.innerHTML = HIGHLIGHTS.map((h) => `<button type="button" class="menu-btn hz-pick${cur === h.id ? " on" : ""}" data-hz="${h.id}" aria-label="تظليل ${h.name}"><i class="hz-sw hz-c${h.id}"></i><span class="menu-label">${h.name}</span></button>`).join("") + (cur ? `<button type="button" class="menu-btn" data-hz="0"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg><span class="menu-label">إزالة</span></button>` : "");
    menu.querySelectorAll("[data-hz]").forEach((b) => b.onclick = async () => {
      closeMenu();
      setHighlight(gi, Number(b.dataset.hz), await markMeta(gi, anchor));
    });
    placeMenu(anchor);
  }
  function openNote(gi, anchor) {
    closeMenu();
    const page = pageOfElement(anchor), m = markOf(gi) || {}, el3 = wordElement(page, gi) || anchor, at = el3 && ayahAt(el3);
    let color = m.c || 0;
    const k = at?.ayah || m.k || reading.selectedKey || "", v = k ? verseParts(k) : null;
    const when = m.t && m.n ? new Intl.DateTimeFormat("ar", { day: "numeric", month: "long", year: "numeric" }).format(new Date(m.t)) : "";
    const sw = (id, label3) => `<button type="button" class="hz-swatch${color === id ? " on" : ""}" data-c="${id}" aria-label="${label3}" aria-pressed="${color === id}">${id ? `<i class="hz-sw hz-c${id}"></i>` : '<i class="hz-sw hz-none"></i>'}<span>${label3}</span></button>`;
    const b = sheet(m.n ? "تعليقك" : "تعليق جديد", `<div class="hz-note-view">
    <div class="hz-note-head"><div class="hz-note-word"></div>${v ? `<div class="ref">سورة ${escapeHtml(v.sname)} · الآية ${ar(shownAyah(v.s, v.a))}</div>` : ""}</div>
    <div class="hz-label">التظليل</div>
    <div class="hz-swatches">${sw(0, "بلا")}${HIGHLIGHTS.map((h) => sw(h.id, h.name)).join("")}</div>
    <div class="hz-label">التعليق</div>
    <textarea class="hz-note-text" rows="6" maxlength="2000" placeholder="ما تريد أن تتذكره عند هذه الكلمة: خطأ تكرر، أو متشابه، أو فائدة…">${escapeHtml(m.n || "")}</textarea>
    <div class="hz-note-meta"><span class="hz-count"></span>${when ? `<span>آخر تعديل: ${when}</span>` : ""}</div>
    <div class="hz-note-actions"><button type="button" class="hz-note-save">حفظ</button><button type="button" class="hz-note-cancel">إلغاء</button>${m.n || m.c ? `<button type="button" class="hz-note-del">حذف</button>` : ""}</div>
    <div class="hz-note-hint">محفوظ في هذا المتصفح، ويظهر في «تظليلاتي وتعليقاتي» من الفهرس.</div></div>`);
    wordText(page, gi).then((t) => {
      const w = b.querySelector(".hz-note-word");
      if (w) w.textContent = t;
    });
    const ta = b.querySelector("textarea"), count = b.querySelector(".hz-count");
    const upd = () => {
      count.textContent = `${ar(ta.value.length)} / ${ar(2e3)}`;
    };
    upd();
    ta.addEventListener("input", upd);
    b.querySelectorAll("[data-c]").forEach((x) => x.onclick = () => {
      color = Number(x.dataset.c);
      b.querySelectorAll("[data-c]").forEach((y) => {
        const on = y === x;
        y.classList.toggle("on", on);
        y.setAttribute("aria-pressed", String(on));
      });
    });
    b.querySelector(".hz-note-save").onclick = async () => {
      const text = ta.value, meta = await markMeta(gi, anchor);
      b.remove();
      setHighlight(gi, color, meta);
      setNote(gi, text, meta);
      showToast(text.trim() ? "حُفظ التعليق" : color ? "حُفظ التظليل" : "أُزيل التعليق");
    };
    b.querySelector(".hz-note-cancel").onclick = () => b.remove();
    const del = b.querySelector(".hz-note-del");
    if (del) del.onclick = () => {
      b.remove();
      setNote(gi, "");
      setHighlight(gi, 0);
      showToast("حُذف");
    };
    if (!m.n) setTimeout(() => ta.focus(), 60);
  }
  function loadList(key) {
    const x = storageJsonGet(key, []);
    return Array.isArray(x) ? x : [];
  }
  function saveList(key, list) {
    return storageJsonSet(key, list);
  }
  var RECENT_VISITS_LIMIT = 5;
  function archivePreviousVisit(item) {
    if (!item || !Number.isFinite(+item.page)) return;
    const key = STORAGE_KEYS.recentVisits, list = loadList(key).filter((x) => Number(x?.page) !== +item.page);
    list.unshift({ page: +item.page, savedAt: +item.savedAt || Date.now() });
    saveList(key, list.slice(0, RECENT_VISITS_LIMIT));
  }
  function saveLastPosition() {
    storageJsonSet(STORAGE_KEYS.lastPosition, { page: reading.currentPage, savedAt: Date.now() });
    recordJuzProgress(reading.currentPage);
    recordKahfVisit(reading.currentPage);
  }
  var JUZ_PROGRESS_KEY = "zad:juz-progress-v1";
  var juzProgressEntry = (() => {
    try {
      const e = readerEntryParams();
      return e.code && e.juz ? { code: e.code, juz: e.juz } : null;
    } catch (_) {
      return null;
    }
  })();
  function recordKahfVisit(page) {
    const p = Number(page);
    if (!(p >= 293 && p <= 304)) return;
    const visits = storageJsonGet("zad:kahf-pages-v1", {}) || {};
    visits[p] = Date.now();
    storageJsonSet("zad:kahf-pages-v1", visits);
  }
  function recordJuzProgress(page) {
    const p = Number(page);
    if (!Number.isInteger(p)) return;
    const tracked = [];
    const summary = storageJsonGet("zad:today-khatmah-v1", null);
    if (summary && summary.code && Array.isArray(summary.mine)) {
      for (const j of summary.mine) if (j && !j.done) tracked.push([summary.code, Number(j.n)]);
    }
    if (juzProgressEntry) tracked.push([juzProgressEntry.code, juzProgressEntry.juz]);
    if (!tracked.length) return;
    const progress = storageJsonGet(JUZ_PROGRESS_KEY, {}) || {};
    let changed2 = false;
    for (const [code, n] of tracked) {
      const range = JUZ_PAGES[n - 1];
      if (!range || p < range[0] || p > range[1]) continue;
      const byCode = progress[code] || (progress[code] = {});
      if (!(Number(byCode[n]) >= p)) {
        byCode[n] = p;
        changed2 = true;
      }
    }
    if (!changed2) return;
    const keep = new Set(tracked.map(([code]) => code));
    for (const code of Object.keys(progress)) if (!keep.has(code)) delete progress[code];
    storageJsonSet(JUZ_PROGRESS_KEY, progress);
  }
  function saveReaderSurface(surface, extra = {}) {
    storageJsonSet(STORAGE_KEYS.lastSurface, { surface, page: reading.currentPage, savedAt: Date.now(), ...extra });
  }
  function cleanConsumedReaderTarget() {
    try {
      const url = new URL(location.href);
      for (const key of ["home", "listen", "juz", "page", "surah", "ayah"]) url.searchParams.delete(key);
      const direct = directQuranPath();
      if (direct?.mode === "read" && !direct.surah) url.searchParams.set("page", String(reading.currentPage));
      if (/^#ayah=/i.test(url.hash)) url.hash = "";
      history.replaceState(history.state, "", url.href);
    } catch (_) {
    }
  }
  function enterReaderSurface({ consumeTarget = true, fromHome = false } = {}) {
    saveLastPosition();
    saveReaderSurface("reader");
    if (fromHome) {
      reading.readerReturnToListen = false;
      reading.readerReturnToQuranHome = true;
      storageSet(STORAGE_KEYS.readerParent, "quran-home");
    }
    if (consumeTarget) cleanConsumedReaderTarget();
  }
  function updatePage(animate = true, savePosition = true) {
    placeCurrentPage(animate);
    pageChanged(savePosition);
  }
  function placeCurrentPage(animate) {
    if (isScrollView()) {
      showPage(reading.currentPage, animate);
      return;
    }
    track.style.transition = animate ? "transform .31s cubic-bezier(.2,.78,.2,1)" : "none";
    track.style.transform = `translateX(${-(TOTAL_PAGES - reading.currentPage) * 100}vw)`;
  }
  function pageChanged(savePosition) {
    document.dispatchEvent(new CustomEvent("zad:page-changed", { detail: reading.currentPage }));
    document.getElementById("prevBtn").disabled = reading.currentPage === 1;
    document.getElementById("nextBtn").disabled = reading.currentPage === TOTAL_PAGES;
    document.getElementById("desktopPrevBtn").disabled = reading.currentPage === 1;
    document.getElementById("desktopNextBtn").disabled = reading.currentPage === TOTAL_PAGES;
    closeMenu();
    syncPageBookmarkButton();
    if (savePosition) saveLastPosition();
    const milestone = pageMilestoneLabel(reading.currentPage);
    if (milestone) showNotice(milestone);
  }
  async function go(p) {
    if (!reading.readerBooted) {
      reading.readerGoPending = true;
      await reading.readerBootReady;
    }
    const target = Math.max(1, Math.min(TOTAL_PAGES, Number(p) || 1));
    if (reading.navigationBusy || target === reading.currentPage) {
      if (reading.readerGoPending) {
        reading.readerGoPending = false;
        loading.classList.add("hide");
      }
      return;
    }
    reading.navigationBusy = true;
    try {
      await ensurePage(target);
      clearVerseSelection();
      const from = reading.currentPage, jump = reading.readerBooted && Math.abs(target - from) > 2;
      if (jump) archivePreviousVisit({ page: from, savedAt: Date.now() });
      reading.currentPage = target;
      noteReturnPoint(from, target, jump);
      updatePage(true);
      enterReaderSurface({ consumeTarget: true });
      requestAnimationFrame(() => {
        const s = document.querySelector(`.page[data-page="${target}"] .page-stage`);
        if (s) s.scrollTop = 0;
      });
      prefetchAround(target).then(() => trimPageDom(target));
    } catch (e) {
      console.error("QCF page load failed", target, e);
      showToast("تعذّر تحميل الصفحة " + ar(target));
    } finally {
      reading.navigationBusy = false;
      if (reading.readerGoPending) {
        reading.readerGoPending = false;
        loading.classList.add("hide");
      }
    }
  }
  var SWIPE_DECIDE_PX = 10;
  var SWIPE_COMMIT_RATIO = 0.2;
  var SWIPE_FLICK = 0.45;
  var trackBase = () => -(TOTAL_PAGES - reading.currentPage) * 100;
  function snapBack() {
    track.style.transition = "transform .26s cubic-bezier(.2,.78,.2,1)";
    track.style.transform = `translateX(${trackBase()}vw)`;
  }
  function bindPageSwipe() {
    let s = null;
    track.addEventListener("pointerdown", (e) => {
      if (s || isScrollView() || document.documentElement.classList.contains("guide-on") || e.pointerType === "mouse" && e.button !== 0) return;
      s = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, horiz: null, recent: [{ x: e.clientX, t: e.timeStamp }] };
    });
    track.addEventListener("pointermove", (e) => {
      if (!s || e.pointerId !== s.id) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (s.horiz === null) {
        if (Math.hypot(dx, dy) < SWIPE_DECIDE_PX) return;
        s.horiz = Math.abs(dx) > Math.abs(dy) * 1.15 && !reading.navigationBusy;
        if (!s.horiz) return;
        s.x = e.clientX;
        track.style.transition = "none";
        try {
          track.setPointerCapture(e.pointerId);
        } catch (_) {
        }
        closeMenu();
        return;
      }
      if (!s.horiz) return;
      const edge = dx > 0 && reading.currentPage >= TOTAL_PAGES || dx < 0 && reading.currentPage <= 1;
      s.dx = edge ? dx / 3 : dx;
      s.recent.push({ x: e.clientX, t: e.timeStamp });
      if (s.recent.length > 5) s.recent.shift();
      track.style.transform = `translateX(calc(${trackBase()}vw + ${s.dx}px))`;
    });
    const end = (e) => {
      if (!s || e.pointerId !== s.id) return;
      const st = s;
      s = null;
      if (!st.horiz) return;
      const a = st.recent[0], b = st.recent[st.recent.length - 1];
      const v = b.t > a.t && e.timeStamp - b.t < 90 ? (b.x - a.x) / (b.t - a.t) : 0;
      const dir = Math.sign(st.dx), target = reading.currentPage + dir;
      const far = Math.abs(st.dx) > innerWidth * SWIPE_COMMIT_RATIO;
      const flick = Math.abs(v) > SWIPE_FLICK && Math.sign(v) === dir && Math.abs(st.dx) > 24;
      if (e.type === "pointercancel" || !dir || !(far || flick) || target < 1 || target > TOTAL_PAGES) {
        snapBack();
        return;
      }
      const before = reading.currentPage;
      go(target).then(() => {
        if (reading.currentPage === before) snapBack();
      });
    };
    track.addEventListener("pointerup", end);
    track.addEventListener("pointercancel", end);
  }
  var RETURN_AFTER_TURNS = 3;
  var RETURN_OPEN_MS = 5e3;
  var returnPoint = null;
  var returnBtn = null;
  var returningNow = false;
  function returnPill() {
    if (returnBtn) return returnBtn;
    returnBtn = document.createElement("div");
    returnBtn.className = "zk-return";
    returnBtn.innerHTML = `<button type="button" class="zk-return-tab" aria-label="الرجوع إلى موضع القراءة"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button><div class="zk-return-more"><button type="button" class="zk-return-go"><span>الرجوع إلى</span><b></b></button><button type="button" class="zk-return-x" aria-label="إخفاء"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
    returnBtn.querySelector(".zk-return-tab").onclick = () => returnBtn.classList.contains("open") ? foldReturnPill() : openReturnPill();
    returnBtn.querySelector(".zk-return-go").onclick = () => {
      const p = returnPoint?.page;
      hideReturnPill();
      if (p) {
        returningNow = true;
        go(p).finally(() => {
          returningNow = false;
        });
      }
    };
    returnBtn.querySelector(".zk-return-x").onclick = hideReturnPill;
    document.body.append(returnBtn);
    return returnBtn;
  }
  function openReturnPill() {
    const el3 = returnPill();
    clearTimeout(el3._t);
    el3.classList.add("show", "open");
    el3._t = setTimeout(foldReturnPill, RETURN_OPEN_MS);
  }
  function foldReturnPill() {
    if (returnBtn) {
      clearTimeout(returnBtn._t);
      returnBtn.classList.remove("open");
    }
  }
  function hideReturnPill() {
    returnPoint = null;
    if (returnBtn) {
      clearTimeout(returnBtn._t);
      returnBtn.classList.remove("show", "open");
    }
  }
  function noteReturnPoint(from, to, jump) {
    if (jump && !returningNow) {
      const page = returnPoint?.page || from;
      if (page === to) {
        hideReturnPill();
        return;
      }
      returnPoint = { page, turns: 0 };
      const el3 = returnPill(), bottom = document.querySelector(".bottom");
      if (bottom) document.documentElement.style.setProperty("--reader-bottom-h", bottom.offsetHeight + "px");
      el3.querySelector(".zk-return-go b").textContent = ar(page);
      el3.querySelector(".zk-return-go").setAttribute("aria-label", `الرجوع إلى الصفحة ${ar(page)}`);
      requestAnimationFrame(openReturnPill);
      return;
    }
    if (!returnPoint) return;
    if (to === returnPoint.page || ++returnPoint.turns >= RETURN_AFTER_TURNS) hideReturnPill();
  }
  var ghPop = null;
  var ghAll = null;
  var ghPage = 0;
  var ghDismiss = null;
  function closeGharibPop() {
    ghPop?.remove();
    ghPop = null;
    ghDismiss = null;
    if (ghAll) {
      clearTimeout(ghAll._t);
      ghAll.classList.remove("show");
    }
  }
  function showGharibAll(page) {
    ghPage = page;
    const bottom = document.querySelector(".bottom");
    if (bottom) document.documentElement.style.setProperty("--reader-bottom-h", bottom.offsetHeight + "px");
    if (!ghAll) {
      ghAll = document.createElement("button");
      ghAll.type = "button";
      ghAll.className = "gh-all";
      ghAll.textContent = "جميع معاني الصفحة";
      ghAll.onclick = () => {
        ghAll.classList.remove("show");
        closeGharibPop();
        openGharibSheet(ghPage);
      };
      document.body.append(ghAll);
    }
    clearTimeout(ghAll._t);
    requestAnimationFrame(() => ghAll.classList.add("show"));
  }
  function openGharibPop(g2, word, page) {
    clearVerseSelection();
    const el3 = document.createElement("div");
    el3.className = "gh-pop";
    el3.setAttribute("role", "dialog");
    el3.setAttribute("aria-label", "معنى الكلمة");
    el3.dataset.from = String(g2.from);
    el3.innerHTML = `<p><b></b><span class="gh-sep">:</span><span class="gh-m"></span></p>`;
    el3.querySelector("b").textContent = g2.text;
    el3.querySelector(".gh-m").textContent = g2.meaning;
    document.body.append(el3);
    const r = word.getBoundingClientRect(), w = el3.offsetWidth, h = el3.offsetHeight;
    const x = Math.max(10, Math.min(innerWidth - w - 10, r.left + r.width / 2 - w / 2));
    const below = r.bottom + 10 + h < innerHeight - 60;
    el3.style.left = x + "px";
    el3.style.top = (below ? r.bottom + 10 : r.top - 10 - h) + "px";
    el3.style.setProperty("--ax", Math.max(16, Math.min(w - 16, r.left + r.width / 2 - x)) + "px");
    el3.classList.add(below ? "below" : "above");
    requestAnimationFrame(() => el3.classList.add("in"));
    ghPop = el3;
    showGharibAll(page);
  }
  async function openGharibSheet(page) {
    const items = await gharibOfPage(page);
    const rows = items.map((it) => {
      const v = verseParts(it.ayah);
      return `<div class="gh-row" data-report="${escapeHtml(`غريب الصفحة ${page}، الآية ${it.ayah}: ${it.text}`)}" data-ayah="${escapeHtml(it.ayah)}" data-gi="${it.from}"><i aria-label="الآية ${ar(v.a)}">${ar(v.a)}</i><p><b>${escapeHtml(it.text)}</b><span class="gh-sep">:</span>${escapeHtml(it.meaning)}</p></div>`;
    }).join("") || '<p class="gh-none">لا غريب في هذه الصفحة</p>';
    const b = sheet(`معاني الصفحة ${ar(page)}`, `<div class="gh-list">${rows}</div><div class="source zc-source"><div class="source-line"><span>المصدر: ${escapeHtml(GHARIB_SOURCE)}</span></div></div>`);
    if (items.length) b.querySelector(".zc-source").appendChild(reportToggle(b.querySelector(".gh-list"), { id: "gharib" }, (row) => {
      const v = verseParts(row.dataset.ayah);
      return { page, gi: Number(row.dataset.gi), surah: v.s, ayah: v.a, riwaya: "hafs" };
    }));
  }
  function placeMenu(anchor) {
    const r = anchor.getBoundingClientRect();
    menu.classList.add("show");
    menu.classList.remove("below");
    const key = anchor.dataset?.ayah || anchor.closest?.("[data-ayah]")?.dataset.ayah, page = anchor.closest?.(".page");
    let top = r.top, bottom = r.bottom;
    if (key && page) for (const el3 of page.querySelectorAll(`[data-ayah="${String(key).replace(/[^0-9:]/g, "")}"]`)) {
      const b = el3.getBoundingClientRect();
      if (b.height) {
        top = Math.min(top, b.top);
        bottom = Math.max(bottom, b.bottom);
      }
    }
    const half = Math.max(128, menu.offsetWidth / 2 + 8), need = menu.offsetHeight * 1.16 + 14;
    const x = Math.max(half, Math.min(innerWidth - half, r.left + r.width / 2));
    let y, below = false;
    if (top >= need) y = top;
    else if (innerHeight - bottom >= need) {
      y = bottom;
      below = true;
    } else if (r.top >= need) y = r.top;
    else {
      y = r.bottom;
      below = true;
    }
    menu.classList.toggle("below", below);
    menu.style.left = x + "px";
    menu.style.top = y + "px";
  }
  function closeMenu() {
    menu.classList.remove("show", "word");
    if (!document.body.classList.contains("hidden-tools")) showToolsFor(2800);
  }
  var WORD_ICONS = {
    qiraat: '<path d="M4 6h16M4 12h10M4 18h7"/><circle cx="18" cy="16" r="3"/>',
    meaning: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
    mutashabihat: '<rect x="3" y="5" width="10" height="6" rx="1.5"/><rect x="11" y="13" width="10" height="6" rx="1.5"/>',
    highlight: '<path d="M9 15l-4 4h6l1-1"/><path d="M8.5 14.5l8-8 3 3-8 8z"/>',
    note: '<path d="M5 5h14v10H9l-4 4z"/>',
    more: '<rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/>'
  };
  function openPrimaryMenu(anchor, gi = null) {
    const ayahRow = `<div class="menu-row">
    <button type="button" class="menu-btn play" data-act="listen"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7Z"/></svg><span class="menu-label">${isSurahOnly() ? "استماع للسورة" : "استماع"}</span></button>
    <button type="button" class="menu-btn" data-act="tafsir"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"><path d="M5.333 3c2.46-.003 4.836.887 6.667 2.5V21a10.07 10.07 0 0 0-6.667-2.5c-1.562 0-2.343 0-2.688-.22a1.160 1.160 0 0 1-.424-.425C2 17.51 2 16.895 2 15.663v-9.26c0-1.428 0-2.141.549-2.72c.548-.579 1.11-.609 2.234-.668Q5.056 3 5.333 3m13.334 0A10.07 10.07 0 0 0 12 5.5V21a10.07 10.07 0 0 1 6.667-2.5c1.562 0 2.343 0 2.688-.22c.207-.133.291-.218.424-.425c.221-.345.221-.96.221-2.192v-9.26c0-1.428 0-2.141-.549-2.72s-1.11-.609-2.234-.668Q18.944 3 18.667 3"/></g></svg><span class="menu-label">التفسير</span></button>
    <button type="button" class="menu-btn" data-act="share"><svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.4"/><circle cx="6" cy="12" r="2.4"/><circle cx="18" cy="19" r="2.4"/><path d="M8.2 10.9l7.6-4.7M8.2 13.1l7.6 4.7"/></svg><span class="menu-label">مشاركة</span></button></div>`;
    const wordBtn = (k, label3) => `<button type="button" class="menu-btn" data-word="${k}"><svg viewBox="0 0 24 24">${WORD_ICONS[k]}</svg><span class="menu-label">${label3}</span></button>`;
    const wordRow = gi == null ? "" : `<div class="menu-row word-row">${wordBtn("meaning", "المعنى")}${wordBtn("highlight", "تظليل")}${wordBtn("note", "تعليق")}${wordBtn("more", "المزيد")}</div>`;
    menu.classList.toggle("word", gi != null);
    menu.classList.toggle("op-off", offlineBlocked("base"));
    const gh = gi != null ? gharibAt(pageOfElement(anchor), gi) : null;
    const meanRow = gh ? `<div class="menu-mean"><b>${escapeHtml(gh.text)}</b><span class="gh-sep">:</span>${escapeHtml(gh.meaning)}</div>` : "";
    menu.classList.toggle("has-mean", !!gh);
    menu.innerHTML = ayahRow + wordRow + meanRow;
    bindPrimaryMenu();
    menu.querySelectorAll("[data-word]").forEach((b) => b.onclick = () => {
      const k = b.dataset.word;
      if (k === "highlight") return openHighlightPicker(gi, anchor);
      if (k === "note") return openNote(gi, anchor);
      openWordCard(gi, anchor, k === "more" ? null : k);
    });
    placeMenu(anchor);
    if (gi != null) hasMutashabihat(gi).then((yes) => {
      const row = menu.querySelector(".word-row");
      if (!yes || !row || !menu.classList.contains("show")) return;
      row.querySelector('[data-word="meaning"]').insertAdjacentHTML("afterend", wordBtn("mutashabihat", "متشابهات"));
      const nb = row.querySelector('[data-word="mutashabihat"]');
      nb.onclick = () => openWordCard(gi, anchor, "mutashabihat");
    });
  }
  function openShareMenu() {
    menu.classList.remove("word");
    menu.innerHTML = `
    <button type="button" class="menu-btn" data-share="share"><svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.1.1l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.1-.1l-2 2A5 5 0 0 0 12 20l1.1-1.1"/></svg><span class="menu-label">رابط</span></button>
    <button type="button" class="menu-btn" data-share="copy"><svg viewBox="0 0 24 24"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg><span class="menu-label">نسخ</span></button>`;
    menu.querySelectorAll("[data-share]").forEach((b) => b.onclick = () => doShare(b.dataset.share));
    if (reading.selectedAnchor) placeMenu(reading.selectedAnchor);
  }
  function bindPrimaryMenu() {
    menu.querySelectorAll("[data-act]").forEach((b) => b.onclick = () => {
      const a = b.dataset.act;
      if (a === "share") {
        openShareMenu();
        return;
      }
      closeMenu();
      if (a === "listen") startSelected();
      if (a === "tafsir") openAyahCard();
    });
  }
  function verseTextCached(k) {
    const out = [];
    for (const data of reading.pages.values()) for (const line of data.lines || []) for (const w of line.words || [])
      if (w.verse_key === k && w.type === "word" && w.text) out.push(w.text);
    return out.join(" ");
  }
  function collectVerseWords(data, k, out) {
    let found = false;
    for (const line of data?.lines || []) for (const w of line.words || []) {
      if (w.verse_key === k && w.type === "word" && w.text) {
        out.push(w.text);
        found = true;
      }
    }
    return found;
  }
  async function verseTextFull(k, pageHint = null) {
    const uthmani = uthmaniVerseNow(k) || await uthmaniVerse(k);
    if (uthmani) return uthmani;
    return cleanSimpleQuranText(await verseTextFromPages(k, pageHint));
  }
  async function verseTextFromPages(k, pageHint = null) {
    const out = [];
    const hinted = Number(pageHint);
    let start = null;
    if (hinted >= 1 && hinted <= TOTAL_PAGES) start = Math.max(1, hinted - 1);
    else {
      const indexedStart = await getVersePage(k).catch(() => null);
      start = indexedStart || Math.max(1, reading.currentPage - 1);
    }
    let seen = false;
    for (let p = start; p <= Math.min(TOTAL_PAGES, start + 3); p++) {
      try {
        const data = await getPageData(p), found = collectVerseWords(data, k, out);
        if (seen && !found) break;
        seen = seen || found;
      } catch (_) {
        break;
      }
    }
    return out.length ? out.join(" ") : verseTextCached(k);
  }
  function directQuranSurah(s) {
    return (document.querySelector('meta[name="zk-direct-reader"]')?.content || "").split(",").includes(String(s));
  }
  function directQuranPath() {
    const m = /^\/quran-(read|listen)(?:\/([1-9]\d{0,2}))?\/?$/.exec(location.pathname);
    if (!m || m[2] && !directQuranSurah(m[2])) return null;
    return { mode: m[1], surah: m[2] ? Number(m[2]) : null };
  }
  function publicSurahUrl(s, ayah = null) {
    const n = Number(s), u = new URL(`/quran-read/${n}/`, location.origin);
    const a = Number(ayah);
    if (Number.isInteger(a) && a >= 1) u.searchParams.set("ayah", String(a));
    return u.href;
  }
  function publicJuzUrl(j) {
    const n = Number(j);
    return new URL(`/quran-read/?juz=${n}`, location.origin).href;
  }
  function linkFor(k) {
    const [s, a] = String(k || "").split(":").map(Number);
    return publicSurahUrl(s, a);
  }
  function ayahFromHash() {
    const m = location.hash.match(/^#ayah=(\d{1,3}):(\d{1,3})$/);
    if (!m) return null;
    const s = Number(m[1]), a = Number(m[2]), max = Number(reading.chapterMap.get(s)?.verses_count || 0);
    return s >= 1 && s <= 114 && a >= 1 && a <= max ? `${s}:${a}` : null;
  }
  function readerEntryParams() {
    const q = new URLSearchParams(location.search);
    const direct = directQuranPath();
    const rawCode = String(q.get("code") || "").trim().toUpperCase();
    const code = rawCode.slice(0, 4);
    const rawJuz = Number(q.get("juz")), rawPage = Number(q.get("page"));
    const juz = Number.isInteger(rawJuz) && rawJuz >= 1 && rawJuz <= 30 ? rawJuz : null;
    const page = Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= TOTAL_PAGES ? rawPage : null;
    const surah = direct ? direct.surah : Number(q.get("surah")), ayah = Number(q.get("ayah")), fromZad = q.get("from") === "zad";
    const home = direct ? direct.mode === "read" && !surah && !page && !juz : q.get("home") === "1";
    const listen = direct ? direct.mode === "listen" : q.get("listen") === "1";
    const qari = String(q.get("qari") || "").trim();
    return {
      code,
      juz,
      page,
      surah: Number.isInteger(surah) && surah >= 1 && surah <= 114 ? surah : null,
      ayah: Number.isInteger(ayah) && ayah >= 1 ? ayah : null,
      qari: RECITERS.some((r) => r.id === qari) ? qari : null,
      autoplay: q.get("play") === "1",
      home,
      listen,
      fromZad,
      direct: direct?.mode || ""
    };
  }
  function zadReturnUrl() {
    const { code } = readerEntryParams();
    return code ? `/#${encodeURIComponent(code)}` : "/?zad=1";
  }
  async function copyText(t, msg = "تم النسخ") {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(t);
      else {
        const box = document.createElement("textarea");
        box.value = t;
        box.setAttribute("readonly", "");
        box.style.cssText = "position:fixed;opacity:0;pointer-events:none";
        document.body.appendChild(box);
        box.select();
        const ok = document.execCommand("copy");
        box.remove();
        if (!ok) throw new Error("copy unavailable");
      }
      showToast(msg);
    } catch (_) {
      showToast("تعذّر النسخ من هذا المتصفح");
    }
  }
  function ayahShareText(k, text, withLink = false) {
    const v = verseParts(k), lines2 = [`﴿${text}﴾`, `سورة ${v.sname}، الآية ${ar(v.a)}`];
    if (withLink) lines2.push(linkFor(k));
    return lines2.join("\n");
  }
  async function doShare(kind) {
    if (!reading.selectedKey) return;
    const key = reading.selectedKey, text = await verseTextFull(key, reading.currentPage);
    try {
      if (kind === "copy") {
        await copyText(ayahShareText(key, text));
        closeMenu();
        return;
      }
      const message = ayahShareText(key, text, true);
      if (navigator.share) await navigator.share({ text: message });
      else await copyText(message, "تم نسخ المحتوى للمشاركة");
    } catch (e) {
      if (e?.name !== "AbortError") showToast("تعذّرت المشاركة الآن");
    }
    closeMenu();
  }
  var MARK_KINDS = [["read", "علامة القراءة", "القراءة"], ["hifz", "علامة الحفظ", "الحفظ"], ["review", "علامة المراجعة", "المراجعة"]];
  var markKind = (x) => MARK_KINDS.some(([k]) => k === x?.kind) ? x.kind : "read";
  function loadPageBookmarks() {
    const list = loadList(STORAGE_KEYS.pageBookmarks), best = /* @__PURE__ */ new Map();
    for (const item of list) {
      const page = Number(item?.page);
      if (!Number.isInteger(page) || page < 1 || page > TOTAL_PAGES) continue;
      const k = markKind(item), cur = best.get(k);
      if (!cur || (Number(item.savedAt) || 0) > (Number(cur.savedAt) || 0)) best.set(k, { page, savedAt: Number(item.savedAt) || 0, kind: k });
    }
    const result = MARK_KINDS.map(([k]) => best.get(k)).filter(Boolean);
    if (list.length !== result.length || list.some((x) => !x?.kind)) saveList(STORAGE_KEYS.pageBookmarks, result);
    return result;
  }
  function marksOnPage(page = reading.currentPage) {
    return loadPageBookmarks().filter((x) => Number(x.page) === Number(page));
  }
  function syncPageBookmarkButton() {
    const btn = document.getElementById("bookmarkBtn"), here = marksOnPage(), marked = here.length > 0;
    btn.classList.toggle("marked", marked);
    btn.dataset.kind = marked ? here[0].kind : "";
    btn.setAttribute("aria-pressed", String(marked));
    btn.setAttribute("aria-label", "العلامات");
    btn.title = marked ? MARK_KINDS.find(([k]) => k === here[0].kind)[1] : "أضف علامة";
    btn.querySelector(".bookmark-label").textContent = btn.title;
  }
  function setPageBookmark(page, marked, kind = "read") {
    const p = Number(page);
    if (!Number.isInteger(p) || p < 1 || p > TOTAL_PAGES) return false;
    const others = loadPageBookmarks().filter((x) => x.kind !== kind);
    const kept = marked ? others : loadPageBookmarks().filter((x) => !(x.kind === kind && Number(x.page) === p));
    const list = marked ? [...others, { page: p, savedAt: Date.now(), kind }] : kept;
    if (!saveList(STORAGE_KEYS.pageBookmarks, list)) {
      showToast("تعذّر حفظ التغيير على هذا الجهاز");
      return false;
    }
    refreshPageBookmarks();
    return true;
  }
  var ribbon = (kind) => `<svg class="mk-ribbon mk-${kind}" viewBox="0 0 24 32" aria-hidden="true"><path d="M3 0h18v30l-9-6-9 6Z"/></svg>`;
  function openMarksPicker() {
    const marks2 = loadPageBookmarks(), page = reading.currentPage;
    const b = sheet("العلامات", `<div class="mk-list">${MARK_KINDS.map(([k, label3]) => {
      const m = marks2.find((x) => x.kind === k), here = m && Number(m.page) === Number(page);
      const where = !m ? "لم تُضف بعد" : here ? "على هذه الصفحة" : `الآن على الصفحة ${ar(m.page)}`;
      return `<button type="button" class="mk-row${here ? " on" : ""}" data-kind="${k}">${ribbon(k)}<span><b>${label3}</b><small>${where}</small></span><em>${here ? "إزالة" : m ? "انقلها إلى هنا" : "ضعها هنا"}</em></button>`;
    }).join("")}</div>`);
    b.querySelectorAll(".mk-row").forEach((r) => r.onclick = () => {
      const k = r.dataset.kind, here = r.classList.contains("on"), label3 = MARK_KINDS.find(([x]) => x === k)[1];
      b.remove();
      const before = loadPageBookmarks();
      if (setPageBookmark(page, !here, k)) showToast(here ? `أُزيلت ${label3}` : `${label3} على الصفحة ${ar(page)}`, { action: "تراجع", run: () => {
        if (saveList(STORAGE_KEYS.pageBookmarks, before)) refreshPageBookmarks();
      } });
    });
  }
  function togglePageBookmark() {
    openMarksPicker();
  }
  function renderPageBookmark(root) {
    const here = marksOnPage(root.dataset.page), meta = root.querySelector(".page-meta");
    root.querySelectorAll(".page-bookmark").forEach((x) => x.remove());
    here.forEach((m, i) => {
      const pin = document.createElement("span");
      pin.className = `page-bookmark mk-${m.kind}`;
      pin.setAttribute("role", "img");
      pin.style.setProperty("--mk-i", i);
      pin.innerHTML = '<svg viewBox="0 0 24 32" aria-hidden="true"><path d="M3 0h18v30l-9-6-9 6Z"/></svg>';
      pin.setAttribute("aria-label", `${MARK_KINDS.find(([k]) => k === m.kind)[1]} على الصفحة ${ar(root.dataset.page)}`);
      meta?.appendChild(pin);
    });
  }
  function refreshPageBookmarks() {
    document.querySelectorAll('.page[data-loaded="1"]').forEach(renderPageBookmark);
    syncPageBookmarkButton();
  }
  function isQiraatWord(word) {
    const r = document.documentElement.dataset.riwaya;
    return !!(r && r !== "hafs" && word?.querySelector?.('[class^="dk-c"],[class*=" dk-c"]'));
  }
  function toggleStopMark(k, page) {
    const before = stopMark(), here = before?.ayah === k;
    if (!setStopMark(here ? null : { page, ayah: k })) {
      showToast("تعذّر حفظ التغيير على هذا الجهاز");
      return;
    }
    const v = verseParts(k);
    showToast(here ? "أُزيلت علامة التوقف" : `علامة التوقف عند الآية ${ar(shownAyah(v.s, v.a))}`, { action: "تراجع", run: () => setStopMark(before) });
  }
  var stopRing = '<svg class="mk-ribbon mk-stop" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.2"/></svg>';
  async function openStopMark() {
    const st = stopMark();
    if (!st) return;
    await go(Number(st.page));
    showToolsFor(5400);
    const a = ayahElements(st.ayah, document.querySelector(`.page[data-page="${Number(st.page)}"]`))[0];
    if (a) selectVerse(st.ayah, a, true);
  }
  async function jumpToPageBookmark() {
    const st = stopMark(), marks2 = [...st ? [{ stop: true, page: Number(st.page), ayah: st.ayah }] : [], ...loadPageBookmarks()];
    if (!marks2.length) {
      showToast("لحفظ موضعك، اضغط «أضف علامة» من أدوات القراءة، أو المس رقم الآية");
      return;
    }
    const goMark = async (m) => {
      if (m.stop) return openStopMark();
      await go(m.page);
      showToolsFor(5400);
    };
    if (marks2.length === 1) return goMark(marks2[0]);
    const row = (m, i) => {
      if (m.stop) {
        const v = verseParts(m.ayah);
        return `<button type="button" class="mk-row" data-i="${i}">${stopRing}<span><b>علامة التوقف</b><small>الصفحة ${ar(m.page)} · سورة ${escapeHtml(v.sname)} · الآية ${ar(shownAyah(v.s, v.a))}</small></span></button>`;
      }
      return `<button type="button" class="mk-row" data-i="${i}">${ribbon(m.kind)}<span><b>${MARK_KINDS.find(([k]) => k === m.kind)[1]}</b><small>الصفحة ${ar(m.page)}</small></span></button>`;
    };
    const b = sheet("الانتقال إلى العلامة", `<div class="mk-list">${marks2.map(row).join("")}</div>`);
    b.querySelectorAll(".mk-row").forEach((r) => r.onclick = () => {
      b.remove();
      goMark(marks2[Number(r.dataset.i)]);
    });
  }
  function sheet(title, inner) {
    const b = document.createElement("div");
    b.className = "backdrop";
    b.innerHTML = `<section class="sheet"><div class="sheethead"><h3>${escapeHtml(title)}</h3><button type="button" class="close-sheet">إغلاق</button></div>${inner}</section>`;
    b.onclick = (e) => {
      if (e.target === b || e.target.closest(".close-sheet")) b.remove();
    };
    document.body.appendChild(b);
    return b;
  }
  function openAuthorInfo() {
    sheet("عن د. وهبة الزحيلي", `<div class="author-bio">
    د. وهبة الزحيلي عالم وفقيه سوري وأستاذ جامعي، عُرف بمؤلفاته في الفقه وأصوله والتفسير. ومن كتبه «التفسير الوجيز»، الذي يقدّم معاني الآيات بأسلوب مختصر وواضح.
  </div><div class="author-note">اعتمدنا في إعداد هذا النص على النسخة المصوَّرة المتاحة من الكتاب، إذ لا تتوفر نسخة رقمية رسمية منشورة على الإنترنت. وقد نُقِّح النص بعناية قدر الإمكان، لكن الخطأ وارد، وجلَّ من لا يخطئ.</div>`);
  }
  async function focusVerseForTafsir(key) {
    const p = await getVersePage(key).catch(() => null);
    if (p) {
      await ensurePage(p);
      if (p !== reading.currentPage) {
        reading.currentPage = p;
        updatePage(true);
        prefetchAround(p).then(() => trimPageDom(p));
      }
    }
    const pageRoot = document.querySelector(`.page[data-page="${p || reading.currentPage}"]`);
    let matches = pageRoot ? ayahElements(key, pageRoot) : [];
    if (!matches.length) matches = ayahElements(key);
    clearAyahHighlight();
    matches.forEach((x) => x.classList.add("selected"));
    reading.selectedKey = key;
    reading.selectedAnchor = matches[0] || null;
  }
  async function openTafsir() {
    if (!reading.selectedKey) {
      showToast("اختر آية أولًا");
      return;
    }
    const b = sheet("التفسير الوجيز", `<div class="tafsir-view"></div>`);
    const view = b.querySelector(".tafsir-view");
    let renderRequest = 0;
    async function render5(key) {
      const request = ++renderRequest, v = verseParts(key);
      try {
        const record = await tafsirAyahRecord(key);
        if (request !== renderRequest || !b.isConnected) return;
        if (!record) {
          showToast("لم يُعثر على تفسير هذه الآية");
          return;
        }
        let fadl = null;
        try {
          fadl = await tafsirFadlForSurah(v.s);
        } catch (fadlErr) {
          console.warn("tafsir fadl unavailable", fadlErr);
        }
        if (request !== renderRequest || !b.isConnected) return;
        const fadlHtml = fadl ? `<details class="tafsir-fadl">
        <summary>${escapeHtml("فضل سورة " + v.sname)}</summary>
        <div class="tafsir-fadl-text">${escapeHtml(fadl.text || "")}</div>
      </details>` : "";
        const prev = previousAyahRef(v.s, v.a), next = nextAyahRef(v.s, v.a);
        view.innerHTML = `<div class="ref">سورة ${escapeHtml(v.sname)} · الآية ${ar(v.a)}</div>
        <div class="tafsir">${escapeHtml(record.text)}</div>
        ${fadlHtml}
        <div class="tafsir-nav">
          <button class="tafsir-nav-btn" type="button" data-tafsir-nav="prev" ${prev ? "" : "disabled"}>‹ الآية السابقة</button>
          <button class="tafsir-nav-btn" type="button" data-tafsir-nav="next" ${next ? "" : "disabled"}>الآية التالية ›</button>
        </div>
        <div class="source"><div class="source-line"><span>د. وهبة الزحيلي</span><button class="tafsir-more" type="button">اقرأ المزيد</button></div></div>`;
        const sheetEl = b.querySelector(".sheet");
        if (sheetEl) sheetEl.scrollTop = 0;
        view.querySelector(".tafsir-more").onclick = () => {
          b.remove();
          openAuthorInfo();
        };
        view.querySelectorAll("[data-tafsir-nav]").forEach((btn) => btn.onclick = async () => {
          const ref2 = btn.dataset.tafsirNav === "prev" ? previousAyahRef(v.s, v.a) : nextAyahRef(v.s, v.a);
          if (!ref2 || !b.isConnected) return;
          const nextKey = `${ref2.s}:${ref2.a}`;
          view.querySelectorAll("[data-tafsir-nav]").forEach((x) => x.disabled = true);
          try {
            await focusVerseForTafsir(nextKey);
            if (b.isConnected) await render5(nextKey);
          } catch (err) {
            console.error(err);
            showToast("تعذر الانتقال إلى الآية");
          }
        });
      } catch (err) {
        console.error(err);
        if (b.isConnected) showToast("تعذر فتح التفسير");
      }
    }
    await render5(reading.selectedKey);
  }
  var zadReturnBtn = document.getElementById("backBtn");
  var zadReturnHoldTimer = null;
  var zadReturnHeld = false;
  function cancelZadReturnHold() {
    clearTimeout(zadReturnHoldTimer);
    zadReturnHoldTimer = null;
  }
  function initReadingTools() {
    onGesture("tap", ({ ayah, anchor, gi, point, event, word }) => {
      clearWordPick();
      const dismissed = ghDismiss && performance.now() - ghDismiss.t < 1200 ? ghDismiss : null;
      ghDismiss = null;
      if (dismissed && !reciteCovers(ayah)) {
        const other = gharibAt(pageOfElement(anchor), gi);
        if (other && String(other.from) !== dismissed.from) openGharibPop(other, word || anchor, pageOfElement(anchor));
        return;
      }
      if (reciteCovers(ayah)) {
        toggleRecitedAyah(ayah);
        return;
      }
      if (event?.target?.closest?.(".word.end")) {
        toggleStopMark(ayah, pageOfElement(anchor));
        return;
      }
      if (gi != null && markOf(gi)?.n) {
        openNote(gi, anchor);
        return;
      }
      const gh = gharibAt(pageOfElement(anchor), gi);
      if (gh) {
        openGharibPop(gh, word || anchor, pageOfElement(anchor));
        return;
      }
      if (gi != null && isQiraatWord(word)) {
        openWordCard(gi, anchor, "qiraat");
        return;
      }
      const on = selectVerse(ayah, anchor, false, point);
      if (on) showToolsFor(2800);
    });
    onGesture("longPress", ({ ayah, anchor, gi, point, event }) => {
      if (reciteCovers(ayah)) return;
      clearTimeout(reading.toolsTimer);
      clearWordPick();
      const end = event?.target?.closest?.(".dk-end,.word.end");
      if (end) {
        selectVerse(ayah, anchor, true, point);
        if (openMarkerCard(end, ayah)) return;
      } else if (gi != null) pickWord(ayah, anchor, gi, point);
      else selectVerse(ayah, anchor, true, point);
      openPrimaryMenu(anchor, gi);
    });
    window.addEventListener("zad:tafsir-author", () => openAuthorInfo());
    window.addEventListener("online", () => reportTarget.flush());
    bindGestures(track);
    bindPageSwipe();
    initScrollView({
      onPage: (p) => {
        const from = reading.currentPage;
        reading.currentPage = p;
        noteReturnPoint(from, p, false);
        pageChanged(true);
      },
      reposition: () => {
        placeCurrentPage(false);
        if (!isScrollView()) track.scrollTop = 0;
      }
    });
    document.addEventListener?.("pointerdown", (e) => {
      if (!ghPop || e.target.closest?.(".gh-pop,.gh-all")) return;
      const from = ghPop.dataset.from;
      closeGharibPop();
      ghDismiss = { from, t: performance.now() };
    }, { capture: true });
    document.getElementById("prevBtn").onclick = () => go(reading.currentPage - 1);
    document.getElementById("nextBtn").onclick = () => go(reading.currentPage + 1);
    document.getElementById("desktopPrevBtn").onclick = () => go(reading.currentPage - 1);
    document.getElementById("desktopNextBtn").onclick = () => go(reading.currentPage + 1);
    window.addEventListener("storage", (e) => {
      if (e.key === STORAGE_KEYS.pageBookmarks || e.key === null) refreshPageBookmarks();
    });
    document.getElementById("tafsirBtn").onclick = openAyahCard;
    document.getElementById("bookmarkBtn").onclick = togglePageBookmark;
    document.getElementById("readerSearchBtn").onclick = () => openQuranSearch();
    document.getElementById("jumpBookmarkBtn").onclick = jumpToPageBookmark;
    zadReturnBtn.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      zadReturnHeld = false;
      cancelZadReturnHold();
      zadReturnHoldTimer = setTimeout(() => {
        zadReturnHeld = true;
        showToast("الصفحة الرئيسية");
        try {
          navigator.vibrate?.(18);
        } catch (_) {
        }
      }, 560);
    });
    ["pointercancel", "pointerleave"].forEach((type) => zadReturnBtn.addEventListener(type, cancelZadReturnHold));
    zadReturnBtn.addEventListener("pointerup", (e) => {
      cancelZadReturnHold();
      if (zadReturnHeld) {
        zadReturnHeld = false;
        e.preventDefault();
        return;
      }
      location.href = "/";
    });
    zadReturnBtn.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  // src/reader/page-fit.mjs
  var INK_GUARD = 0.45;
  var MIN_LINE_PX = 24;
  var FLOOR_TOLERANCE = 0.9;
  var MIN_LINE_GAP = 6;
  var pageFitJobs = /* @__PURE__ */ new WeakMap();
  function fitPage(p) {
    const root = document.querySelector(`.page[data-page="${p}"]`);
    if (!root) return;
    const stage = root.querySelector(".page-stage"), host = root.querySelector(".mushaf");
    if (!stage || !host) return;
    const normal = [...host.querySelectorAll(".line-inner:not(.surah-line):not(.bismillah-line)")];
    if (!normal.length) return;
    const base = p <= 2 ? 112 : 104;
    const surahBase = p <= 2 ? 116 : 108;
    const basBase = p <= 2 ? 102 : 96;
    const surahs = [...host.querySelectorAll(".surah-line")];
    const bases = [...host.querySelectorAll(".bismillah-line")];
    const job2 = {};
    pageFitJobs.set(root, job2);
    const isCurrent = () => pageFitJobs.get(root) === job2 && root.isConnected && root.querySelector(".mushaf") === host;
    requestAnimationFrame(() => {
      if (!isCurrent() || stage.clientWidth <= 0 || stage.clientHeight <= 0) return;
      const scrollTop = stage.scrollTop;
      normal.forEach((x) => x.style.fontSize = base + "px");
      surahs.forEach((x) => x.style.fontSize = surahBase + "px");
      bases.forEach((x) => x.style.fontSize = basBase + "px");
      stage.classList.remove("scrolls");
      host.style.justifyContent = "center";
      host.style.gap = "0px";
      host.style.paddingTop = "";
      host.style.paddingBottom = "";
      surahs.forEach((x) => x.style.minHeight = "");
      const targetW = Math.min(stage.clientWidth * 0.985, host.clientWidth * 0.995);
      const widthFit = getComputedStyle(host).getPropertyValue("--mushaf-fit-width").trim() === "1";
      const readingH = host.clientHeight;
      const targetH = readingH * 0.955;
      const maxW = Math.max(...normal.map((x) => x.getBoundingClientRect().width), 1);
      const rows = [...host.children];
      const rawH = Math.max(rows.reduce((sum, row) => {
        const inner = row.querySelector(".line-inner");
        if (!inner) return sum;
        const box = inner.getBoundingClientRect(), cs = getComputedStyle(inner);
        return sum + box.height + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
      }, 0), 1);
      const banners = [];
      let bannerExtra = 0;
      surahs.forEach((line) => {
        const banner = line.querySelector("canvas.surah-banner");
        if (!banner) return;
        const aspect = surahGlyphAspect(banner.dataset.glyph);
        if (!(aspect > 0)) return;
        const widthAtBase = maxW * 0.965;
        banners.push({ line, banner, aspect });
        bannerExtra += Math.max(0, widthAtBase / aspect - line.getBoundingClientRect().height);
      });
      const inkGuard = INK_GUARD * (normal[0].getBoundingClientRect().height || base * 1.33);
      const pageH = rawH + bannerExtra + inkGuard;
      const wScale = widthFit ? targetW / maxW : Math.min(1, targetW / maxW);
      const floorScale = Math.min(MIN_LINE_PX / base, wScale);
      const needsSpacing = widthFit || stage.clientWidth > readingH || targetH / pageH < floorScale * FLOOR_TOLERANCE;
      const minGap = (p >= 3 || widthFit) && rows.length > 1 && needsSpacing ? widthFit ? Math.max(MIN_LINE_GAP, base * wScale * 0.15) : MIN_LINE_GAP : 0;
      const gapHeight = minGap * Math.max(0, rows.length - 1);
      const hScale = Math.max(0, (targetH - gapHeight) / pageH);
      const scale = widthFit ? wScale : hScale < floorScale * FLOOR_TOLERANCE ? floorScale : Math.min(wScale, hScale);
      const overflows = scale > hScale + 1e-4;
      normal.forEach((x) => x.style.fontSize = base * scale + "px");
      surahs.forEach((x) => x.style.fontSize = surahBase * scale + "px");
      bases.forEach((x) => x.style.fontSize = basBase * scale + "px");
      banners.forEach(({ line, banner, aspect }) => {
        const w = Math.min(maxW * scale * 0.965, host.clientWidth * 0.96);
        banner.style.width = w + "px";
        line.style.minHeight = w / aspect + "px";
      });
      stage.classList.toggle("scrolls", overflows);
      host.style.justifyContent = overflows ? "flex-start" : "center";
      host.style.gap = minGap + "px";
      if (widthFit && overflows) {
        host.style.paddingTop = Math.ceil(Math.max(10, inkGuard * scale / 2)) + "px";
        host.style.paddingBottom = Math.ceil(Math.max(26, inkGuard * scale)) + "px";
      }
      if (p >= 3 && !overflows && rows.length > 1) {
        const rowHeight = rows.reduce((sum, row) => sum + row.getBoundingClientRect().height, 0);
        const usable = readingH * 0.955;
        const spare = Math.max(0, usable - rowHeight);
        const gap = Math.max(minGap, Math.min(18, spare / (rows.length - 1)));
        host.style.gap = gap.toFixed(2) + "px";
      }
      stage.scrollTop = overflows ? scrollTop : 0;
      if (typeof afterPageFit === "function") afterPageFit(root);
      requestAnimationFrame(() => {
        if (!isCurrent()) return;
        banners.forEach(({ banner }) => renderSurahHeaderCanvas(banner, banner.dataset.glyph));
      });
    });
  }

  // src/reader/appearance.mjs
  var readerBannersStale = false;
  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    storageSet(STORAGE_KEYS.theme, t);
    const btn = document.getElementById("themeBtn");
    btn.innerHTML = t === "dark" ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.2 15.4A8.6 8.6 0 0 1 8.6 3.8a8.8 8.8 0 1 0 11.6 11.6Z"/></svg>';
    btn.setAttribute("aria-label", t === "dark" ? "تفعيل الوضع النهاري" : "تفعيل الوضع الليلي");
    if (document.body.classList.contains("zl-open")) {
      readerBannersStale = true;
      return;
    }
    requestAnimationFrame(() => document.querySelectorAll("canvas.surah-banner").forEach((c) => renderSurahHeaderCanvas(c, c.dataset.glyph)));
  }
  var resizeTimer = null;
  var fittedSize = `${innerWidth}x${innerHeight}`;
  function refitIfResized(delay) {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (document.hidden || !document.hasFocus()) return;
      const size = `${innerWidth}x${innerHeight}`;
      if (size === fittedSize) return;
      fittedSize = size;
      document.querySelectorAll('.page[data-loaded="1"]').forEach((x) => fitPage(Number(x.dataset.page)));
      requestAnimationFrame(() => {
        if (!document.body.classList.contains("hidden-tools")) placeReaderToolbar(reading.selectedAnchor);
      });
    }, delay);
  }
  function readerAfterListen() {
    requestAnimationFrame(() => {
      fittedSize = `${innerWidth}x${innerHeight}`;
      document.querySelectorAll('.page[data-loaded="1"]').forEach((x) => fitPage(Number(x.dataset.page)));
      if (readerBannersStale) {
        readerBannersStale = false;
        document.querySelectorAll("canvas.surah-banner").forEach((c) => renderSurahHeaderCanvas(c, c.dataset.glyph));
      }
    });
  }
  function initAppearance() {
    document.getElementById("themeBtn").onclick = () => setTheme((document.documentElement.dataset.theme || "light") === "light" ? "dark" : "light");
    setTheme(storageGet(STORAGE_KEYS.theme, "light") === "dark" ? "dark" : "light");
    document.addEventListener("prerenderingchange", () => setTheme(storageGet(STORAGE_KEYS.theme, "light") === "dark" ? "dark" : "light"), { once: true });
    document.getElementById("reader").addEventListener("contextmenu", (e) => e.preventDefault());
    document.getElementById("reader").addEventListener("click", (e) => {
      if (e.target.closest("[data-ayah]")) return;
      closeMenu();
      if (!document.body.classList.contains("hidden-tools")) {
        hideTools();
        return;
      }
      placeReaderToolbar(null, { x: e.clientX, y: e.clientY });
      showToolsFor(2800);
    });
    document.querySelectorAll(".chrome,.audio-panel,.audio-fab").forEach((x) => x.addEventListener("click", (e) => e.stopPropagation()));
    document.querySelectorAll(".chrome").forEach((x) => {
      x.addEventListener("pointerdown", () => clearTimeout(reading.toolsTimer));
      x.addEventListener("pointerup", () => showToolsFor(2800));
    });
    document.addEventListener("pointerdown", (e) => {
      if (!e.target.closest(".ayah-menu") && !e.target.closest("[data-ayah]")) closeMenu();
    }, { capture: true });
    window.addEventListener("resize", () => refitIfResized(150));
    window.addEventListener("focus", () => refitIfResized(60));
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) refitIfResized(60);
    });
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => requestAnimationFrame(() => document.querySelectorAll('.page[data-loaded="1"]').forEach((x) => fitPage(Number(x.dataset.page))))).catch(() => {
      });
    }
    document.fonts?.addEventListener?.("loadingdone", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        fittedSize = `${innerWidth}x${innerHeight}`;
        document.querySelectorAll('.page[data-loaded="1"]').forEach((x) => fitPage(Number(x.dataset.page)));
      }, 60);
    });
    window.visualViewport?.addEventListener("resize", () => refitIfResized(150), { passive: true });
  }

  // src/reader/qcf-palettes.mjs
  var QCF_PALETTE_ORDER = ["lt", "la", "lj", "dt", "da", "dj"];
  var qcfPaletteStyles = /* @__PURE__ */ new Map();
  function removeQcfPalettes(fam) {
    qcfPaletteStyles.get(fam)?.remove();
    qcfPaletteStyles.delete(fam);
  }
  function addQcfPalettes(fam) {
    removeQcfPalettes(fam);
    const n = fam.slice(7), page = `.page[data-qfont="${fam}"]`, css = [];
    QCF_PALETTE_ORDER.forEach((key, index) => css.push(`@font-palette-values --q${n}${key}{font-family:"${fam}";base-palette:${index}}`));
    css.push(
      `${page} .word{font-palette:--q${n}lt}`,
      `${page} .word.allah{font-palette:--q${n}la}`,
      `html[data-theme="dark"] ${page} .word{font-palette:--q${n}dt}`,
      `html[data-theme="dark"] ${page} .word.allah{font-palette:--q${n}da}`,
      /* التجويد يغلب لون لفظ الجلالة، كما في مصحف التجويد. */
      `html[data-tajweed="on"] ${page} .word,html[data-tajweed="on"] ${page} .word.allah{font-palette:--q${n}lj}`,
      `html[data-theme="dark"][data-tajweed="on"] ${page} .word,html[data-theme="dark"][data-tajweed="on"] ${page} .word.allah{font-palette:--q${n}dj}`
    );
    const style = document.createElement("style");
    style.dataset.qfont = fam;
    style.textContent = css.join("\n");
    document.head.appendChild(style);
    qcfPaletteStyles.set(fam, style);
  }
  var TAJWEED_KEY = "zad:mushaf-tajweed";
  var TAJWEED_LEGEND = [
    ["المدود", [["tj8", "مدّ ٦ حركات لزوماً"], ["tj7", "مدّ واجب ٤ أو ٥ حركات"], ["tj6", "مدّ ٢ أو ٤ أو ٦ جوازاً"], ["tj5", "مدّ حركتان"]]],
    ["أحكام الحروف", [["tj1", "إخفاء، ومواقع الغنّة (حركتان)"], ["tj3", "إدغام، وما لا يُلفظ"], ["tj2", "تفخيم"], ["tj4", "قلقلة"]]]
  ];
  function setTajweed(on, announce = false) {
    document.documentElement.dataset.tajweed = on ? "on" : "off";
    storageSet(TAJWEED_KEY, on ? "1" : "0");
    const btn = document.getElementById("tajweedBtn");
    if (btn) {
      btn.setAttribute("aria-pressed", String(on));
      btn.classList.toggle("active", on);
    }
    if (announce) showToast(on ? "تم تفعيل وضع التجويد" : "تم إيقاف وضع التجويد");
    if (announce && on) zuFeature("tajweed");
  }
  function initQcfPalettes() {
    {
      const btn = document.getElementById("tajweedBtn");
      const strip = document.getElementById("tajweedStrip");
      if (strip) strip.innerHTML = TAJWEED_LEGEND.map(([title, items]) => `<div class="tj-col"><b>${title}</b>${items.map(([c, name]) => `<span><i class="tj-swatch ${c}"></i>${name}</span>`).join("")}</div>`).join("");
      if (btn) {
        btn.hidden = false;
        btn.onclick = () => {
          const r = document.documentElement.dataset.riwaya;
          if (r && r !== "hafs") {
            showToast("ألوان التجويد لرواية حفص فقط");
            return;
          }
          setTajweed(document.documentElement.dataset.tajweed !== "on", true);
        };
      }
      setTajweed(storageGet(TAJWEED_KEY, "0") === "1");
    }
  }

  // src/reader/guide.mjs
  var DONE = "zad:guide-v3";
  var RESTORE = "zad:guide-restore";
  var PAGE = 3;
  var P = () => document.querySelector(`.page[data-page="${PAGE}"]`);
  var closeAll = () => {
    closeGharibPop();
    closeMenu();
    document.querySelector(".ps-sheet")?._close?.();
    clearVerseSelection();
  };
  var STEPS = [
    {
      title: "اضغط على أي كلمة غير ملوّنة بالذهبي",
      text: "سيتم تحديد الآية كاملةً، وتظهر لك أدوات القراءة: التفسير، والاستماع، والعلامة.",
      target: () => ayahParts("2:9"),
      done: () => !!P()?.querySelector('[data-ayah="2:9"].selected')
    },
    {
      title: "اضغط مطوّلًا على أي كلمة",
      text: "اضغط مطوّلًا على أي كلمة، فتظهر لك قائمة الآية والكلمة: الاستماع والتفسير والمشاركة للآية، والمعنى والتظليل والتعليق للكلمة.",
      target: () => wordByText("2:10", "قلوبهم"),
      done: () => !!document.querySelector(".ayah-menu.show"),
      after: () => closeMenu()
    },
    {
      title: "معاني الكلمات",
      text: "الكلمات الملوّنة بالذهبي هي الكلمات ذات المعاني المشروحة وفق كتاب «السراج في بيان غريب القرآن»، وضغطة واحدة تعرض لك المعنى.",
      target: () => P()?.querySelector(".word.gharib"),
      done: () => !!document.querySelector(".gh-pop"),
      after: () => closeGharibPop(),
      skip: () => !P()?.querySelector(".word.gharib")
    },
    {
      title: "علامة التوقف",
      text: "اضغط على رقم الآية لتضع عندها علامة التوقف، ويمكنك العودة إليها من تبويب «الانتقال إلى» الموجود في الفهرس.",
      target: () => P()?.querySelector('.word.end[data-ayah="2:8"]'),
      done: () => !!P()?.querySelector(".stop-mark")
    },
    {
      title: "التسميع",
      text: "اضغط على رمز العين بجانب رقم الصفحة لحجب الآيات والمساعدة على التسميع. الضغط على مكان الآية يُظهرها، والضغط عليها مرة أخرى يحجبها مجددًا.",
      target: () => P()?.querySelector(".rc-eye"),
      done: () => reciteOn(),
      after: () => endRecite()
    },
    {
      title: "الروايات",
      text: "اضغط هنا لتختار الرواية: حفص أو ورش أو قالون أو غيرها. والاختلاف في كل الروايات هو اختلاف عن رواية حفص، مميّز بلون معيّن، والضغط عليه يفتح بطاقة الاختلاف.",
      target: () => P()?.querySelector(".riwaya-btn"),
      done: () => !!document.querySelector(".riwaya-sheet"),
      view: true,
      after: () => document.querySelector(".riwaya-sheet")?._close?.()
    },
    {
      title: "الانتقال إلى صفحة",
      text: "اضغط على رقم الصفحة لتنتقل إلى أي صفحة أو جزء بسرعة وسهولة.",
      target: () => P()?.querySelector(".page-no"),
      done: () => !!document.querySelector(".ps-sheet"),
      view: true,
      after: () => document.querySelector(".ps-sheet")?._close?.()
    },
    {
      title: "قائمة الأدوات",
      text: "اضغط على زر القائمة لترى بقية الأدوات: جلسة التحفيظ، والعرض الشاقولي، والقراءة التلقائية، والتجويد، والمعاني، والوضع الليلي، ودليل الاستخدام.",
      target: () => document.getElementById("readerMenuBtn"),
      tools: true,
      done: () => !!document.querySelector(".reader-menu:not([hidden])"),
      view: true,
      after: () => document.getElementById("readerMenu")?._close?.()
    }
  ];
  function wordByText(key, plain) {
    const strip = (t) => (t || "").replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, "").replace(/[أإآٱ]/g, "ا");
    const ws = [...P()?.querySelectorAll(`.word[data-ayah="${key}"]:not(.end)`) || []];
    return ws.find((w) => strip(w.dataset.text || w.getAttribute("aria-label") || w.textContent).includes(plain)) || ws.find((w) => !w.classList.contains("gharib"));
  }
  function ayahParts(key) {
    return [...P()?.querySelectorAll(`[data-ayah="${key}"]`) || []];
  }
  function rectOf(t) {
    const els = (Array.isArray(t) ? t : [t]).filter(Boolean);
    let r = null;
    for (const e of els) {
      const b = e.getBoundingClientRect();
      if (!b.width) continue;
      r = r ? { left: Math.min(r.left, b.left), top: Math.min(r.top, b.top), right: Math.max(r.right, b.right), bottom: Math.max(r.bottom, b.bottom) } : { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
    }
    return r;
  }
  var g = null;
  function layout() {
    if (!g) return;
    if (reading.currentPage !== PAGE && !document.querySelector(".ps-sheet") && !g.returning) {
      g.saved.page = reading.currentPage;
      g.returning = true;
      go(PAGE).finally(() => {
        if (g) {
          g.returning = false;
          requestAnimationFrame(layout);
        }
      });
      return;
    }
    const s = STEPS[g.i], t = s.target(), r = rectOf(t);
    const pad4 = 8, el3 = g.el;
    if (!r) return;
    const hole = { l: Math.max(4, r.left - pad4), t: Math.max(4, r.top - pad4), r: Math.min(innerWidth - 4, r.right + pad4), b: Math.min(innerHeight - 4, r.bottom + pad4) };
    const [top, right, bottom, left] = el3.querySelectorAll(".gd-block");
    Object.assign(top.style, { left: "0", top: "0", width: "100%", height: hole.t + "px" });
    Object.assign(bottom.style, { left: "0", top: hole.b + "px", width: "100%", height: Math.max(0, innerHeight - hole.b) + "px" });
    Object.assign(left.style, { left: "0", top: hole.t + "px", width: hole.l + "px", height: hole.b - hole.t + "px" });
    Object.assign(right.style, { left: hole.r + "px", top: hole.t + "px", width: Math.max(0, innerWidth - hole.r) + "px", height: hole.b - hole.t + "px" });
    Object.assign(el3.querySelector(".gd-hole").style, { left: hole.l + "px", top: hole.t + "px", width: hole.r - hole.l + "px", height: hole.b - hole.t + "px" });
    const pulse = el3.querySelector(".gd-pulse");
    pulse.hidden = !s.done;
    Object.assign(pulse.style, { left: (Array.isArray(t) ? r.right - 22 : (r.left + r.right) / 2) + "px", top: (r.top + r.bottom) / 2 + "px" });
    const card = el3.querySelector(".gd-card"), below = innerHeight - hole.b > hole.t;
    card.classList.toggle("below", below);
    card.style.top = below ? hole.b + 14 + "px" : "";
    card.style.bottom = below ? "" : innerHeight - hole.t + 14 + "px";
  }
  function render3() {
    const s = STEPS[g.i], last = g.i === STEPS.length - 1, el3 = g.el;
    el3.querySelector(".gd-count").textContent = `${ar(g.i + 1)} من ${ar(STEPS.length)}`;
    el3.querySelector(".gd-dots").innerHTML = STEPS.map((_, i) => `<i class="${i === g.i ? "on" : i < g.i ? "done" : ""}"></i>`).join("");
    el3.querySelector("h3").textContent = s.title;
    el3.querySelector("p").textContent = s.text;
    el3.querySelector(".gd-try").hidden = !s.done;
    el3.querySelector(".gd-next").textContent = last ? "ابدأ القراءة" : "التالي";
    const skip = el3.querySelector(".gd-skip");
    skip.textContent = last ? "حسنًا" : "تخطي";
    el3.querySelector(".gd-card").classList.remove("in");
    if (s.tools) {
      document.body.classList.remove("hidden-tools");
      showToolsFor(6e5);
    } else hideTools();
    requestAnimationFrame(() => {
      layout();
      requestAnimationFrame(() => el3.querySelector(".gd-card").classList.add("in"));
    });
  }
  function goto(i) {
    STEPS[g.i]?.after?.();
    let n = i;
    while (n < STEPS.length && STEPS[n].skip?.()) n++;
    if (n >= STEPS.length) {
      finish();
      return;
    }
    g.i = n;
    g.doneAt = 0;
    render3();
  }
  function check() {
    if (!g || g.doneAt) return;
    const s = STEPS[g.i];
    if (s.done?.()) {
      g.doneAt = Date.now();
      g.el.querySelector(".gd-card").classList.add("ok");
      setTimeout(() => {
        if (g) {
          g.el.querySelector(".gd-card").classList.remove("ok");
          goto(g.i + 1);
        }
      }, s.view ? 3200 : 1300);
    }
  }
  async function finish() {
    if (!g) return;
    const { saved, el: el3, obs } = g;
    STEPS[g.i]?.after?.();
    obs.disconnect();
    removeEventListener("resize", layout);
    clearInterval(g.timer);
    el3.classList.remove("in");
    setTimeout(() => el3.remove(), 260);
    document.documentElement.classList.remove("guide-on");
    g = null;
    storageSet(DONE, "1");
    closeAll();
    hideTools();
    if (reciteOn() && !saved.recite) endRecite();
    setStopMark(saved.stop);
    if (saved.tajweed) setTajweed(true);
    if (saved.scroll) setScrollView(true, { remember: false });
    if (saved.riwaya !== riwaya()) await setRiwaya(saved.riwaya);
    try {
      localStorage.removeItem(RESTORE);
    } catch {
    }
    if (saved.page !== PAGE) await go(saved.page);
  }
  async function openGuide() {
    if (g) return;
    const saved = {
      page: reading.currentPage,
      riwaya: riwaya(),
      stop: stopMark(),
      recite: reciteOn(),
      tajweed: document.documentElement.dataset.tajweed === "on",
      scroll: isScrollView()
    };
    try {
      localStorage.setItem(RESTORE, JSON.stringify(saved));
    } catch {
    }
    if (saved.recite) endRecite();
    if (saved.tajweed) setTajweed(false);
    if (saved.scroll) setScrollView(false, { remember: false });
    if (saved.riwaya !== "hafs") await setRiwaya("hafs");
    await go(PAGE);
    await new Promise((r) => {
      const t = setInterval(() => {
        if (P()?.dataset.loaded === "1" && P().querySelector(".word.end")) {
          clearInterval(t);
          r();
        }
      }, 60);
      setTimeout(() => {
        clearInterval(t);
        r();
      }, 6e3);
    });
    await new Promise((r) => setTimeout(r, 250));
    const el3 = document.createElement("div");
    el3.className = "guide";
    el3.setAttribute("role", "dialog");
    el3.setAttribute("aria-label", "دليل الاستخدام");
    el3.innerHTML = `<div class="gd-block"></div><div class="gd-block"></div><div class="gd-block"></div><div class="gd-block"></div>
    <div class="gd-hole"></div><i class="gd-pulse"></i>
    <div class="gd-top"><span class="gd-brand">دليل الاستخدام</span><button type="button" class="gd-skip">تخطي</button></div>
    <div class="gd-card"><div class="gd-head"><span class="gd-count"></span><span class="gd-dots"></span></div>
      <h3></h3><p></p>
      <div class="gd-foot"><span class="gd-try">جرّبها الآن</span><button type="button" class="gd-next">التالي</button></div></div>`;
    document.body.appendChild(el3);
    document.documentElement.classList.add("guide-on");
    el3.querySelector(".gd-skip").onclick = finish;
    el3.querySelector(".gd-next").onclick = () => goto(g.i + 1);
    const obs = new MutationObserver(check);
    obs.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-recite"] });
    g = { i: 0, el: el3, obs, saved, doneAt: 0, timer: setInterval(layout, 400) };
    addEventListener("resize", layout);
    requestAnimationFrame(() => el3.classList.add("in"));
    render3();
  }
  function initGuide() {
    document.getElementById("guideBtn")?.addEventListener("click", openGuide);
    try {
      const left = JSON.parse(localStorage.getItem(RESTORE) || "null");
      if (left) {
        localStorage.removeItem(RESTORE);
        setStopMark(left.stop);
        if (left.tajweed) setTajweed(true);
        if (left.riwaya && left.riwaya !== riwaya()) setRiwaya(left.riwaya);
      }
    } catch {
    }
    if (storageGet(DONE, "") !== "1") {
      let t = 0;
      const ready2 = () => !document.querySelector(".backdrop, .quran-index, .zad-listen");
      const start = () => {
        clearTimeout(t);
        t = setTimeout(() => {
          if (!ready2()) {
            start();
            return;
          }
          document.removeEventListener("zad:page-changed", start);
          openGuide();
        }, 1200);
      };
      document.addEventListener("zad:page-changed", start);
      start();
    }
  }

  // src/reader/page-scrubber.mjs
  function surahNameOfPage(p) {
    let best = null, bestId = Infinity;
    for (const [id, ch] of reading.chapterMap || []) {
      const from = Number(ch?.pages?.[0]), to = Number(ch?.pages?.[1]);
      if (from <= p && p <= to && Number(id) < bestId) {
        best = ch;
        bestId = Number(id);
      }
    }
    return best?.name_arabic || "";
  }
  function openPageScrubber() {
    if (document.querySelector(".ps-sheet")) return;
    let focus = Number(reading.currentPage) || 1;
    const scrim = document.createElement("div");
    scrim.className = "ps-scrim";
    const el3 = document.createElement("div");
    el3.className = "ps-sheet";
    el3.setAttribute("role", "dialog");
    el3.setAttribute("aria-label", "تصفّح الصفحات");
    const ticks = JUZ_PAGES.slice(1).map(([from]) => `<i style="right:${((from - 1) / (TOTAL_PAGES - 1) * 100).toFixed(2)}%"></i>`).join("");
    const arrow = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
    el3.innerHTML = `<div class="ps-head">
      <button type="button" class="ps-step" data-d="-1" aria-label="الصفحة السابقة">${arrow("m9 6 6 6-6 6")}</button>
      <div class="ps-now" aria-live="polite"><b></b><span></span></div>
      <button type="button" class="ps-step" data-d="1" aria-label="الصفحة التالية">${arrow("m15 6-6 6 6 6")}</button>
    </div>
    <div class="ps-bar"><div class="ps-ticks" aria-hidden="true">${ticks}</div><input type="range" min="1" max="${TOTAL_PAGES}" step="1" dir="rtl" aria-label="رقم الصفحة"></div>
    <div class="ps-juzrow"><button type="button" class="ps-juz" data-dir="-1"></button><button type="button" class="ps-juz" data-dir="1"></button></div>`;
    document.body.append(scrim, el3);
    const range = el3.querySelector("input"), now = el3.querySelector(".ps-now");
    const [prevJ, nextJ] = el3.querySelectorAll(".ps-juz");
    const [prevP, nextP] = el3.querySelectorAll(".ps-step");
    const mark = (p) => {
      focus = Math.max(1, Math.min(TOTAL_PAGES, p));
      const j = juzForPage(focus);
      range.value = String(focus);
      range.style.setProperty("--pct", ((focus - 1) / (TOTAL_PAGES - 1) * 100).toFixed(2) + "%");
      now.querySelector("b").textContent = ar(focus);
      now.querySelector("span").textContent = [surahNameOfPage(focus), `الجزء ${ar(j)}`].filter(Boolean).join(" · ");
      prevP.disabled = focus <= 1;
      nextP.disabled = focus >= TOTAL_PAGES;
      prevJ.hidden = j <= 1;
      nextJ.hidden = j >= 30;
      prevJ.innerHTML = `${arrow("m9 6 6 6-6 6")}الجزء ${ar(j - 1)}`;
      nextJ.innerHTML = `الجزء ${ar(j + 1)}${arrow("m15 6-6 6 6 6")}`;
    };
    const open = (p) => {
      mark(p);
      if (focus !== Number(reading.currentPage)) go(focus);
    };
    range.addEventListener("input", () => mark(Number(range.value)));
    range.addEventListener("change", () => open(Number(range.value)));
    el3.querySelectorAll(".ps-step").forEach((b) => b.onclick = () => open(focus + Number(b.dataset.d)));
    el3.querySelectorAll(".ps-juz").forEach((b) => b.onclick = () => {
      const j = juzForPage(focus) + Number(b.dataset.dir);
      if (j >= 1 && j <= 30) open(Number(JUZ_PAGES[j - 1][0]));
    });
    const close = () => {
      scrim.remove();
      el3.remove();
      document.removeEventListener("keydown", onKey2);
    };
    const onKey2 = (e) => {
      if (e.key === "Escape") close();
    };
    el3._close = close;
    scrim.onclick = close;
    document.addEventListener("keydown", onKey2);
    mark(focus);
  }

  // src/reader/search-text.mjs
  function searchNormalize(s) {
    return String(s || "").replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/#\d+/g, "").replace(/[يو]ٕ/g, "ء").replace(/ٰ/g, "ا").replace(/[ً-ٟۖ-ۭـ‍]/g, "").replace(/[أإآٱ]/g, "ا").replace(/[ؤئ]/g, "ء").replace(/ى/g, "ي").replace(/واة/g, "اة").replace(/\s+/g, " ").trim();
  }
  function searchMatcher(query) {
    const q = searchNormalize(query);
    if (!q) return null;
    const parts = [...q].map((c, i) => {
      if (c === " ") return " ?";
      if (c === "ه" && (i === q.length - 1 || q[i + 1] === " ")) return "[هة]";
      return c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    });
    return new RegExp(parts.join("[اء]*"));
  }

  // src/reader/state.mjs
  var storedReciter = storageJsonGet(STORAGE_KEYS.qari, null);
  var savedQueue = storageJsonGet("zad:player:queue:v1", {}) || {};
  var PAGE_DATA_CACHE_LIMIT = 12;
  var pageDataLoads = /* @__PURE__ */ new Map();
  var pageLoads = /* @__PURE__ */ new Map();
  var qcfFontLoads = /* @__PURE__ */ new Map();
  var indexExcerptCache = storageJsonGet(STORAGE_KEYS.indexExcerpts, {}) || {};
  var indexExcerptSaveTimer = null;
  function scheduleIndexExcerptSave() {
    clearTimeout(indexExcerptSaveTimer);
    indexExcerptSaveTimer = setTimeout(() => storageJsonSet(STORAGE_KEYS.indexExcerpts, indexExcerptCache), 180);
  }
  function initState() {
    playback.reciter = RECITERS.find((r) => r.id === storedReciter?.id) || defaultReciter();
    playback.continuousMode = storageGet(STORAGE_KEYS.continuous, "0") === "1";
    playback.playbackQueue = Array.isArray(savedQueue.items) ? savedQueue.items.filter((x) => x && Number.isInteger(x.s) && x.s >= 1 && x.s <= 114 && typeof x.id === "string").slice(0, 300) : [];
    if (typeof indexExcerptCache !== "object" || Array.isArray(indexExcerptCache)) indexExcerptCache = {};
    reading.readerBootReady = new Promise((resolve) => {
      reading.readerBootDone = () => {
        reading.readerBooted = true;
        resolve();
      };
    });
  }

  // src/reader/library.mjs
  function revelationArabic(place) {
    return String(place || "").toLowerCase() === "madinah" ? "مدنية" : "مكية";
  }
  function juzStartPage(j) {
    return Number(JUZ_PAGES[Math.max(0, Math.min(29, j - 1))]?.[0] || 1);
  }
  function localQuarterRowsForJuz(j) {
    const start = (j - 1) * 8;
    return LOCAL_HIZB_QUARTERS.slice(start, start + 8).map((x, i) => ({
      rub: start + i + 1,
      surah: Number(x[0]),
      ayah: Number(x[1]),
      page: Number(x[2]),
      phase: (start + i) % 4,
      hizb: Math.floor((start + i) / 4) + 1
    }));
  }
  async function verseExcerptForIndex(k, p) {
    if (indexExcerptCache[k]) return indexExcerptCache[k];
    const data = reading.pages.get(Number(p)) || await getPageData(Number(p)), out = [];
    for (const line of data?.lines || []) for (const w of line.words || []) {
      if (w.verse_key === k && w.type === "word" && w.text) {
        out.push(w.text);
        if (out.length >= 4) break;
      }
    }
    const txt = out.length ? cleanSimpleQuranText(out.slice(0, 4).join(" ")) + "…" : "";
    if (txt) {
      indexExcerptCache[k] = txt;
      scheduleIndexExcerptSave();
    }
    return txt;
  }
  var HUB_PLAY_ICON = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7Z"/></svg>';
  var HUB_SHARE_ICON = '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.5M8.2 13.2l7.6 4.5"/></svg>';
  var HUB_DOWNLOAD_ICON = '<svg viewBox="0 0 24 24"><path d="M12 3v11"/><path d="m8 10 4 4 4-4"/><path d="M5 18v2h14v-2"/></svg>';
  var HUB_CHECK_ICON = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.2 2.2 4.9-5"/></svg>';
  var AUDIO_CACHE_NAME = "zad-audio-v1";
  var AUDIO_OFFLINE_UNAVAILABLE = "هذه السورة غير متاحة للتشغيل دون اتصال";
  var MP3QURAN_READS_URL = "https://mp3quran.net/api/v3/ayat_timing/reads";
  var audioDownloadJobs = /* @__PURE__ */ new Map();
  var audioDownloadPreparing = false;
  function audioPackageKey(s, r = playback.reciter) {
    return `${r.id}:${Number(s) || 1}`;
  }
  function audioOfflinePackages() {
    const value = storageJsonGet(STORAGE_KEYS.audioOffline, {});
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  }
  function getAudioOfflinePackage(s, r = playback.reciter) {
    return audioOfflinePackages()[audioPackageKey(s, r)] || null;
  }
  function putAudioOfflinePackage(pkg) {
    const all = audioOfflinePackages();
    all[pkg.key] = pkg;
    storageJsonSet(STORAGE_KEYS.audioOffline, all);
  }
  function removeAudioOfflinePackage(s, r = playback.reciter) {
    const all = audioOfflinePackages();
    delete all[audioPackageKey(s, r)];
    storageJsonSet(STORAGE_KEYS.audioOffline, all);
  }
  async function audioPackageCached(pkg) {
    if (!pkg || !Array.isArray(pkg.urls) || !pkg.urls.length || !("caches" in window)) return false;
    try {
      const cache3 = await caches.open(AUDIO_CACHE_NAME);
      for (let i = 0; i < pkg.urls.length; i += 24) {
        const checks = await Promise.all(pkg.urls.slice(i, i + 24).map((url) => cache3.match(url, { ignoreVary: true })));
        if (checks.some((hit) => !hit)) return false;
      }
      return true;
    } catch (_) {
      return false;
    }
  }
  function audioDownloadTag(s, r = playback.reciter) {
    return `surah:${r.id}:${Number(s) || 1}`;
  }
  function setAudioDownloadButton(btn, state2, pct = 0) {
    if (!btn) return;
    btn.classList.toggle("downloaded", state2 === "downloaded");
    btn.classList.toggle("downloading", state2 === "downloading");
    btn.disabled = state2 === "downloading";
    if (state2 === "downloaded") {
      btn.innerHTML = HUB_CHECK_ICON;
      btn.setAttribute("aria-label", "إدارة تنزيل السورة للاستماع دون اتصال");
    } else if (state2 === "downloading") {
      btn.textContent = `${ar(Math.max(0, Math.min(100, Number(pct) || 0)))}٪`;
      btn.setAttribute("aria-label", "جارٍ تنزيل السورة للاستماع دون اتصال");
    } else {
      btn.innerHTML = HUB_DOWNLOAD_ICON;
      btn.setAttribute("aria-label", "تنزيل السورة للاستماع دون اتصال");
    }
  }
  async function buildSurahAudioPackage(s, r = playback.reciter) {
    s = Math.max(1, Math.min(114, Number(s) || 1));
    const key = audioPackageKey(s, r), resources = [], ownedUrls = [], sharedUrls = [];
    const add = (url, kind = "audio", owned = true) => {
      if (!url) return;
      resources.push({ url, kind });
      (owned ? ownedUrls : sharedUrls).push(url);
    };
    const sourceId = ayahAudioSourceId(s, r);
    if (sourceId) {
      for (let a = 1; a <= maxAyah(s); a++) add(`https://everyayah.com/data/${sourceId}/${pad3(s)}${pad3(a)}.mp3`, "audio", true);
      if (r.provider === "ayah" && r.ayahBasmalaPrelude && s !== 1 && s !== 9) add(`https://everyayah.com/data/${r.everyAyahId}/001001.mp3`, "audio", false);
    } else if (r.provider === "mp3quran-timed") {
      const timed = await getMp3Timing(s, r), read = timed.read;
      const timingUrl = `https://mp3quran.net/api/v3/ayat_timing?surah=${s}&read=${read.id}`;
      const src = (read.folder_url.endsWith("/") ? read.folder_url : read.folder_url + "/") + pad3(s) + ".mp3";
      add(MP3QURAN_READS_URL, "support", false);
      add(timingUrl, "support", true);
      add(src, "audio", true);
    } else if (isSurahOnly(r)) {
      add(wholeSurahAudioUrl(s, r), "audio", true);
    } else throw new Error("offline audio provider");
    const urls = [...new Set(resources.map((x) => x.url))];
    return { version: 2, key, reciterId: r.id, reciterName: r.name, surah: s, urls, ownedUrls: [...new Set(ownedUrls)], sharedUrls: [...new Set(sharedUrls)], resources, downloadedAt: Date.now() };
  }
  async function downloadedAudioPackagesForSurah(s, verify = true) {
    const out = [];
    for (const r of RECITERS) {
      const pkg = getAudioOfflinePackage(s, r);
      if (!pkg) continue;
      if (!verify) {
        out.push({ r, pkg });
        continue;
      }
      const ok = await audioPackageCached(pkg);
      if (ok) out.push({ r, pkg });
      else removeAudioOfflinePackage(s, r);
    }
    return out;
  }
  function activateOfflineReciter(r) {
    if (!r || r.id === playback.reciter.id) return false;
    playback.playbackRequestId++;
    try {
      audio.pause();
      audioPreload.pause();
    } catch (_) {
    }
    playback.activeSegment = null;
    playback.activeTimingRows = null;
    playback.segmentAdvancing = false;
    try {
      releaseAudioPreload();
    } catch (_) {
    }
    try {
      delete audio.dataset.source;
      delete audio.dataset.playMode;
      audio.removeAttribute("src");
      audio.load();
    } catch (_) {
    }
    playback.reciter = r;
    storageJsonSet(STORAGE_KEYS.qari, playback.reciter);
    const q = document.getElementById("panelQari");
    if (q) q.value = playback.reciter.id;
    try {
      updatePlayer();
    } catch (_) {
    }
    return true;
  }
  function chooseOfflineReciterForSurah(s, rows) {
    return new Promise((resolve) => {
      let settled = false;
      const finish2 = (r) => {
        if (settled) return;
        settled = true;
        try {
          b.remove();
        } catch (_) {
        }
        resolve(r || null);
      };
      const choices = rows.map(({ r }) => `<button type="button" class="audio-qari-choice" data-offline-play-qari="${escapeHtml(r.id)}"><span>${escapeHtml(r.name)}</span><small>متاح دون اتصال ✓</small></button>`).join("");
      const b = sheet("اختر القارئ", `<div class="audio-offline-prompt">اختر من التلاوات المنزّلة لهذه السورة:</div><div class="audio-qari-choices">${choices}</div>`);
      b.querySelectorAll("[data-offline-play-qari]").forEach((btn) => btn.onclick = () => {
        const r = rows.find((x) => x.r.id === btn.dataset.offlinePlayQari)?.r || null;
        finish2(r);
      });
      b.addEventListener("click", (e) => {
        if (e.target === b || e.target.closest(".close-sheet")) finish2(null);
      });
    });
  }
  async function ensureOfflinePlaybackReciter(s, { chooseWhenMultiple = false, confirmDifferent = false } = {}) {
    if (navigator.onLine) return true;
    const rows = await downloadedAudioPackagesForSurah(s, true);
    if (!rows.length) {
      showToast(AUDIO_OFFLINE_UNAVAILABLE);
      return false;
    }
    const current3 = rows.find(({ r }) => r.id === playback.reciter.id) || null;
    if (rows.length > 1 && chooseWhenMultiple || !current3 && confirmDifferent) {
      const chosen2 = await chooseOfflineReciterForSurah(s, rows);
      if (!chosen2) return false;
      activateOfflineReciter(chosen2);
      return true;
    }
    if (current3) return true;
    if (rows.length === 1) {
      const chosen2 = rows[0].r, changed2 = activateOfflineReciter(chosen2);
      if (changed2) showToast(`سيبدأ التشغيل بصوت ${chosen2.name}`);
      return true;
    }
    const chosen = await chooseOfflineReciterForSurah(s, rows);
    if (!chosen) return false;
    activateOfflineReciter(chosen);
    return true;
  }
  async function refreshAudioDownloadButton(btn, s) {
    const rows = await downloadedAudioPackagesForSurah(s, true);
    setAudioDownloadButton(btn, rows.length ? "downloaded" : "available");
  }
  async function pruneRetiredAudioPackages() {
    const all = audioOfflinePackages(), known = new Set(RECITERS.map((r) => r.id));
    const retired = Object.keys(all).filter((key) => !known.has(key.split(":")[0]));
    if (!retired.length) return;
    const remainingRefs = /* @__PURE__ */ new Set();
    for (const [key, pkg] of Object.entries(all)) if (!retired.includes(key)) for (const url of pkg?.urls || []) remainingRefs.add(url);
    try {
      const cache3 = await caches.open(AUDIO_CACHE_NAME);
      for (const key of retired) for (const url of all[key]?.ownedUrls || []) if (!remainingRefs.has(url)) await cache3.delete(url, { ignoreVary: true });
    } catch (_) {
    }
    for (const key of retired) delete all[key];
    storageJsonSet(STORAGE_KEYS.audioOffline, all);
  }
  async function deleteSurahAudioPackages(s, reciterIds, btn) {
    const ids = new Set((reciterIds || []).map(String));
    if (!ids.size) return;
    const all = audioOfflinePackages(), deleteKeys = [];
    for (const id of ids) deleteKeys.push(`${id}:${Number(s) || 1}`);
    const remainingRefs = /* @__PURE__ */ new Set();
    for (const [key, pkg] of Object.entries(all)) {
      if (deleteKeys.includes(key)) continue;
      for (const url of pkg?.urls || []) remainingRefs.add(url);
    }
    try {
      const cache3 = await caches.open(AUDIO_CACHE_NAME);
      for (const key of deleteKeys) {
        const pkg = all[key];
        if (!pkg) continue;
        for (const url of pkg.ownedUrls || []) {
          if (!remainingRefs.has(url)) await cache3.delete(url, { ignoreVary: true });
        }
        delete all[key];
      }
    } catch (_) {
      for (const key of deleteKeys) delete all[key];
    }
    storageJsonSet(STORAGE_KEYS.audioOffline, all);
    await refreshAudioDownloadButton(btn, s);
    showToast(ids.size > 1 ? "حُذفت التنزيلات المحددة" : "حُذف تنزيل السورة");
  }
  async function openDeleteSurahAudio(s, btn) {
    const rows = await downloadedAudioPackagesForSurah(s, true);
    if (!rows.length) {
      setAudioDownloadButton(btn, "available");
      return;
    }
    const items = rows.map(({ r }) => `<label class="audio-offline-checkrow"><input type="checkbox" value="${escapeHtml(r.id)}"><span>${escapeHtml(r.name)}</span></label>`).join("");
    const b = sheet("حذف التنزيل", `<div class="audio-offline-delete-list"><label class="audio-offline-checkrow select-all"><input type="checkbox" id="audioDeleteAll"><span>تحديد الكل</span></label>${items}</div><div class="audio-offline-actions"><button type="button" class="ok">إلغاء</button><button type="button" class="delete">حذف المحدد</button></div>`);
    const all = b.querySelector("#audioDeleteAll"), checks = [...b.querySelectorAll('.audio-offline-checkrow:not(.select-all) input[type="checkbox"]')];
    all.onchange = () => checks.forEach((x) => x.checked = all.checked);
    checks.forEach((x) => x.onchange = () => {
      all.checked = checks.length > 0 && checks.every((c) => c.checked);
      all.indeterminate = checks.some((c) => c.checked) && !all.checked;
    });
    b.querySelector(".ok").onclick = () => b.remove();
    b.querySelector(".delete").onclick = async () => {
      const selected = checks.filter((x) => x.checked).map((x) => x.value);
      if (!selected.length) {
        showToast("اختر قارئًا واحدًا على الأقل");
        return;
      }
      b.remove();
      await deleteSurahAudioPackages(s, selected, btn);
    };
  }
  async function openDownloadedSurahAudio(s, btn) {
    const rows = await downloadedAudioPackagesForSurah(s, true);
    if (!rows.length) {
      setAudioDownloadButton(btn, "available");
      return openAudioDownloadPicker(s, btn);
    }
    const names = rows.map(({ r }) => `<li>${escapeHtml(r.name)}</li>`).join("");
    const more = rows.length < RECITERS.length ? '<button type="button" class="audio-offline-more">تنزيل بصوت قارئ آخر</button>' : "";
    const b = sheet("التشغيل دون اتصال", `<div class="audio-offline-message">هذه السورة متاحة للتشغيل دون اتصال، بصوت القارئ:<ul>${names}</ul>${more}</div><div class="audio-offline-actions"><button type="button" class="ok">حسنًا</button><button type="button" class="delete">حذف</button></div>`);
    b.querySelector(".ok").onclick = () => b.remove();
    b.querySelector(".delete").onclick = () => {
      b.remove();
      openDeleteSurahAudio(s, btn);
    };
    const moreBtn = b.querySelector(".audio-offline-more");
    if (moreBtn) moreBtn.onclick = () => {
      b.remove();
      openAudioDownloadPicker(s, btn);
    };
  }
  async function openAudioDownloadPicker(s, btn) {
    if (!navigator.onLine) {
      showToast("يلزم الاتصال بالإنترنت لتنزيل السورة");
      return;
    }
    if (audioDownloadPreparing || audioDownloadJobs.size) {
      showToast("انتظر اكتمال تنزيل السورة الحالية");
      return;
    }
    const downloaded = await downloadedAudioPackagesForSurah(s, true), have = new Set(downloaded.map((x) => x.r.id));
    const rows = RECITERS.map((r) => `<button type="button" class="audio-qari-choice${have.has(r.id) ? " downloaded" : ""}" data-qari="${escapeHtml(r.id)}"><span>${escapeHtml(r.name)}</span>${have.has(r.id) ? "<small>متاح دون اتصال ✓</small>" : ""}</button>`).join("");
    const b = sheet("تنزيل السورة", `<div class="audio-offline-prompt">بصوت أي قارئ تود تنزيل هذه السورة؟</div><div class="audio-qari-choices">${rows}</div>`);
    b.querySelectorAll("[data-qari]").forEach((x) => x.onclick = async () => {
      const r = RECITERS.find((q) => q.id === x.dataset.qari);
      if (!r) return;
      if (have.has(r.id)) {
        showToast("هذه النسخة متاحة بالفعل دون اتصال");
        return;
      }
      b.remove();
      await downloadSurahAudio(s, btn, r);
    });
  }
  async function downloadSurahAudio(s, btn, r = playback.reciter) {
    if (!navigator.onLine) {
      showToast("يلزم الاتصال بالإنترنت لتنزيل السورة");
      return;
    }
    if (audioDownloadPreparing || audioDownloadJobs.size) {
      showToast("انتظر اكتمال تنزيل السورة الحالية");
      return;
    }
    const existing = getAudioOfflinePackage(s, r);
    if (existing && await audioPackageCached(existing)) {
      await openDownloadedSurahAudio(s, btn);
      return;
    }
    setAudioDownloadButton(btn, "downloading", 0);
    audioDownloadPreparing = true;
    try {
      const pkg = await buildSurahAudioPackage(s, r), tag = audioDownloadTag(s, r);
      const reg = await navigator.serviceWorker?.ready, worker = reg && (reg.active || reg.waiting || reg.installing);
      if (!worker) throw new Error("service worker");
      audioDownloadJobs.set(tag, { s, btn, pkg, r });
      worker.postMessage({ type: "CACHE_AUDIO_PACKAGE", resources: pkg.resources, tag });
      showToast(`جارٍ تنزيل سورة ${reading.chapterMap.get(Number(s))?.name_arabic || ar(s)} بصوت ${r.name}`);
    } catch (e) {
      console.error(e);
      await refreshAudioDownloadButton(btn, s);
      showToast("تعذّر بدء تنزيل السورة الآن");
    } finally {
      audioDownloadPreparing = false;
    }
  }
  function bindSurahDownloadButton(btn, s) {
    btn.dataset.audioDownload = String(s);
    setAudioDownloadButton(btn, "available");
    btn.onclick = async () => {
      if (playback.reciter.riwaya) {
        showToast("تنزيل تلاوات الروايات للاستماع دون اتصال لاحقًا");
        return;
      }
      const rows = await downloadedAudioPackagesForSurah(s, true);
      if (rows.length) await openDownloadedSurahAudio(s, btn);
      else await openAudioDownloadPicker(s, btn);
    };
    refreshAudioDownloadButton(btn, s).catch(() => {
    });
  }
  var quranSearchIndex = storageJsonGet(STORAGE_KEYS.searchIndex, null);
  var quranSearchBuildPromise = null;
  var quranSearchNormalized = /* @__PURE__ */ new Map();
  function searchTextOf(item) {
    let text = quranSearchNormalized.get(item.key);
    if (text === void 0) {
      text = searchNormalize(item.text);
      quranSearchNormalized.set(item.key, text);
    }
    return text;
  }
  async function buildQuranSearchIndex(onProgress = () => {
  }) {
    if (quranSearchIndex) return quranSearchIndex;
    if (quranSearchBuildPromise) return quranSearchBuildPromise;
    quranSearchBuildPromise = (async () => {
      const verses = /* @__PURE__ */ new Map();
      for (let from = 1; from <= TOTAL_PAGES; from += 8) {
        const nums = [];
        for (let p = from; p < from + 8 && p <= TOTAL_PAGES; p++) nums.push(p);
        const batch = await Promise.all(nums.map((p) => getPageData(p)));
        for (const data of batch) {
          for (const line of data?.lines || []) for (const w of line.words || []) {
            if (w.type !== "word" || !w.verse_key || !w.text) continue;
            let item = verses.get(w.verse_key);
            if (!item) {
              const v = verseParts(w.verse_key);
              item = { key: w.verse_key, s: v.s, a: v.a, page: Number(data.page) || 1, text: "" };
              verses.set(w.verse_key, item);
            }
            item.text += (item.text ? " " : "") + w.text;
          }
        }
        onProgress(Math.min(TOTAL_PAGES, from + nums.length - 1), TOTAL_PAGES);
        await new Promise((r) => setTimeout(r, 0));
      }
      quranSearchIndex = [...verses.values()].sort((a, b) => a.s - b.s || a.a - b.a);
      storageJsonSet(STORAGE_KEYS.searchIndex, quranSearchIndex);
      return quranSearchIndex;
    })().finally(() => {
      quranSearchBuildPromise = null;
    });
    return quranSearchBuildPromise;
  }
  var SEARCH_RECENT_KEY = "zad:search-recent";
  var recentSearches = () => {
    try {
      return JSON.parse(localStorage.getItem(SEARCH_RECENT_KEY) || "[]").slice(0, 6);
    } catch (_) {
      return [];
    }
  };
  function rememberSearch(q, mode) {
    const list = recentSearches().filter((x) => !(x.q === q && x.m === mode));
    list.unshift({ q, m: mode });
    try {
      localStorage.setItem(SEARCH_RECENT_KEY, JSON.stringify(list.slice(0, 6)));
    } catch (_) {
    }
  }
  var rootsIndexPromise = null;
  var rootsIndex = () => rootsIndexPromise || (rootsIndexPromise = fetch("/data/words/roots.json", { cache: "force-cache" }).then((r) => {
    if (!r.ok) throw new Error("roots");
    return r.json();
  }).then((d) => d.roots).catch((e) => {
    rootsIndexPromise = null;
    throw e;
  }));
  var normRootQuery = (t) => String(t || "").replace(/[\u064B-\u0652\u0670\s]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي");
  async function openQuranSearch() {
    let mode = "text";
    const currentChapter = [...reading.chapterMap.values()].find((ch) => reading.currentPage >= Number(ch.pages?.[0] || 1) && reading.currentPage <= Number(ch.pages?.[1] || 1));
    const initialS = Number(currentChapter?.id) || 1;
    const b = sheet("البحث في القرآن", `<div class="quran-search-wrap">
    <div class="qs-modes" role="tablist"><button type="button" class="qs-mode on" data-mode="text">النص</button><button type="button" class="qs-mode" data-mode="root">الجذر</button></div>
    <input class="quran-search-input" id="quranSearchInput" type="search" inputmode="search" autocomplete="off" placeholder="اكتب كلمة أو عبارة…" aria-label="البحث في القرآن">
    <div class="qs-recent"></div>
    <div class="quran-search-status" id="quranSearchStatus"></div>
    <div class="quran-search-results" id="quranSearchResults"></div>
    <div class="qs-jump"><div class="qs-jump-h">انتقل إلى</div>
      <div class="qs-jump-row"><select id="qsJumpSurah" aria-label="السورة">${playerSurahOptions(initialS)}</select><select id="qsJumpAyah" aria-label="الآية">${opts(maxAyah(initialS), 1)}</select><button type="button" class="qs-go" id="qsJumpGo">انتقال</button></div>
      <div class="qs-page"><div class="qs-page-label"><b id="qsPageNo"></b><span id="qsPageSurah"></span></div><input type="range" id="qsPageRange" min="1" max="604" step="1" dir="rtl" aria-label="الصفحة"><div class="qs-page-ends"><span>١</span><span>٦٠٤</span></div></div>
    </div></div>`);
    const input = b.querySelector("#quranSearchInput"), status = b.querySelector("#quranSearchStatus"), results = b.querySelector("#quranSearchResults"), recent = b.querySelector(".qs-recent"), jump = b.querySelector(".qs-jump");
    const goKey = async (key, page) => {
      b.remove();
      const hp = document.querySelector(".quran-index");
      if (hp?.dataset.homeMode === "1") reading.readerReturnToQuranHome = true;
      hp?.remove();
      const p = page || await getVersePage(key);
      if (!p) return;
      await go(p);
      await ensurePage(p);
      const a = key && ayahElements(key, document.querySelector(`.page[data-page="${p}"]`) || document)[0];
      if (a) selectVerse(key, a, true);
    };
    const ss = b.querySelector("#qsJumpSurah"), aa = b.querySelector("#qsJumpAyah");
    ss.onchange = () => {
      aa.innerHTML = opts(maxAyah(Number(ss.value) || 1), 1);
    };
    b.querySelector("#qsJumpGo").onclick = () => goKey(`${Number(ss.value) || 1}:${Number(aa.value) || 1}`);
    const pr = b.querySelector("#qsPageRange"), pno = b.querySelector("#qsPageNo"), psu = b.querySelector("#qsPageSurah");
    const showPage2 = (p) => {
      pno.textContent = `الصفحة ${ar(p)}`;
      const n = surahNameOfPage(p);
      psu.textContent = n ? `سورة ${n}` : "";
    };
    pr.value = String(reading.currentPage || 1);
    showPage2(Number(pr.value));
    pr.addEventListener("input", () => showPage2(Number(pr.value)));
    pr.addEventListener("change", () => goKey(null, Number(pr.value)));
    const drawRecent = () => {
      const list = recentSearches();
      recent.innerHTML = list.map((x, i) => `<button type="button" class="qs-chip" data-i="${i}"><span>${escapeHtml(x.q)}</span>${x.m === "root" ? "<small>جذر</small>" : ""}</button>`).join("");
      recent.querySelectorAll("[data-i]").forEach((c) => c.onclick = () => {
        const x = list[Number(c.dataset.i)];
        setMode(x.m);
        input.value = x.q;
        run3();
      });
    };
    const idle = () => {
      const empty = !input.value.trim();
      recent.hidden = !empty || !recentSearches().length;
      jump.hidden = !empty;
      if (empty) {
        results.replaceChildren();
        status.textContent = mode === "root" ? "اكتب حروف الجذر، مثل: قول" : "اكتب حرفين على الأقل.";
      }
    };
    const setMode = (m) => {
      mode = m;
      b.querySelectorAll(".qs-mode").forEach((x) => x.classList.toggle("on", x.dataset.mode === m));
      input.placeholder = m === "root" ? "اكتب الجذر، مثل: قول أو علم" : "اكتب كلمة أو عبارة…";
    };
    b.querySelectorAll(".qs-mode").forEach((x) => x.onclick = () => {
      setMode(x.dataset.mode);
      run3();
    });
    const resultRow = (key, s, a, page, extra = "") => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "quran-search-result";
      btn.innerHTML = `<b>${escapeHtml(uthmaniVerseNow(key) || "")}</b><small>سورة ${escapeHtml(reading.chapterMap.get(s)?.name_arabic || ar(s))} · الآية ${ar(a)}، الصفحة ${ar(page)}${extra}</small>`;
      btn.onclick = () => {
        rememberSearch(input.value.trim(), mode);
        goKey(key, page);
      };
      return btn;
    };
    const fillText = (rows, items, mine) => {
      for (const s of new Set(items.map((x) => x.s))) uthmaniLoad(s).then(() => {
        if (mine !== token) return;
        items.forEach((x, i) => {
          if (x.s === s && rows[i]) {
            const t = uthmaniVerseNow(x.key);
            if (t) rows[i].querySelector("b").textContent = t;
          }
        });
      });
    };
    let token = 0;
    async function run3() {
      const mine = ++token;
      idle();
      if (!input.value.trim()) return;
      results.replaceChildren();
      if (mode === "root") {
        const q2 = normRootQuery(input.value);
        if (q2.length < 2) {
          status.textContent = "اكتب حرفين على الأقل من الجذر.";
          return;
        }
        let R;
        try {
          status.textContent = "جاري البحث…";
          R = await rootsIndex();
        } catch (_) {
          if (mine === token) status.textContent = "تعذّر تحميل الجذور الآن.";
          return;
        }
        if (mine !== token) return;
        const list = R[q2];
        if (!list) {
          const near = Object.keys(R).filter((r) => r.startsWith(q2)).slice(0, 12);
          status.textContent = near.length ? "لا يوجد جذر بهذه الحروف تمامًا. هل تقصد:" : "لا يوجد جذر بهذه الحروف.";
          const box = document.createElement("div");
          box.className = "qs-recent";
          box.innerHTML = near.map((r) => `<button type="button" class="qs-chip" data-r="${r}">${r}</button>`).join("");
          box.querySelectorAll("[data-r]").forEach((c) => c.onclick = () => {
            input.value = c.dataset.r;
            run3();
          });
          results.appendChild(box);
          return;
        }
        const words = list.reduce((n, x) => n + x[3], 0);
        status.textContent = `الجذر «${q2}»: ${ar(words)} كلمة في ${ar(list.length)} آية${list.length > 150 ? "، وهذه أول ١٥٠" : ""}`;
        const items = list.slice(0, 150).map(([s, a, page, n]) => ({ key: `${s}:${a}`, s, a, page, n }));
        const frag2 = document.createDocumentFragment(), rows2 = items.map((x) => resultRow(x.key, x.s, x.a, x.page, x.n > 1 ? ` · ${ar(x.n)} كلمات` : ""));
        rows2.forEach((r) => frag2.appendChild(r));
        results.appendChild(frag2);
        fillText(rows2, items, mine);
        return;
      }
      const q = normalizeArabic(input.value.trim()), matcher = searchMatcher(input.value);
      if (q.length < 2) {
        status.textContent = "اكتب حرفين على الأقل.";
        return;
      }
      if (!quranSearchIndex) {
        status.textContent = "جاري تجهيز البحث لأول مرة…";
      }
      let index;
      try {
        index = await buildQuranSearchIndex((p, total) => {
          if (mine === token) status.textContent = `تجهيز البحث… ${ar(Math.round(p / total * 100))}٪`;
        });
      } catch (_) {
        if (mine === token) status.textContent = "تعذر تجهيز البحث الآن.";
        return;
      }
      if (mine !== token) return;
      const matches = [];
      for (const item of index) {
        if (matcher.test(searchTextOf(item))) {
          matches.push(item);
          if (matches.length >= 80) break;
        }
      }
      status.textContent = matches.length ? `${ar(matches.length)} نتيجة${matches.length >= 80 ? " أولى" : ""}` : "لا توجد نتائج.";
      const frag = document.createDocumentFragment(), rows = matches.map((item) => {
        const r = resultRow(item.key, item.s, item.a, item.page);
        if (!uthmaniVerseNow(item.key)) r.querySelector("b").textContent = cleanSimpleQuranText(item.text);
        return r;
      });
      rows.forEach((r) => frag.appendChild(r));
      results.appendChild(frag);
      fillText(rows, matches, mine);
    }
    drawRecent();
    idle();
    let timer = 0;
    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(run3, 180);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && input.value.trim()) {
        rememberSearch(input.value.trim(), mode);
        drawRecent();
      }
    });
  }
  function openReaderJump(closeHub = () => {
  }) {
    const currentChapter = [...reading.chapterMap.values()].find((ch) => reading.currentPage >= Number(ch.pages?.[0] || 1) && reading.currentPage <= Number(ch.pages?.[1] || 1));
    const initialS = Number(currentChapter?.id) || Number(playback.play.surah) || 1;
    const b = sheet("انتقل إلى", `<div class="settings"><div class="field"><label>السورة</label><select id="readerJumpSurah">${playerSurahOptions(initialS)}</select></div><div class="field"><label>الآية</label><select id="readerJumpAyah">${opts(maxAyah(initialS), 1)}</select></div><button type="button" class="apply" id="applyReaderJump">انتقال</button></div>`);
    const ss = b.querySelector("#readerJumpSurah"), aa = b.querySelector("#readerJumpAyah");
    ss.onchange = () => {
      aa.innerHTML = opts(maxAyah(Number(ss.value) || 1), 1);
    };
    b.querySelector("#applyReaderJump").onclick = async () => {
      const s = Number(ss.value) || 1, a = Number(aa.value) || 1, key = `${s}:${a}`;
      const p = await getVersePage(key);
      b.remove();
      closeHub();
      if (!p) return;
      await go(p);
      await ensurePage(p);
      const anchor = ayahElements(key, document.querySelector(`.page[data-page="${p}"]`) || document)[0];
      if (anchor) selectVerse(key, anchor, true);
    };
  }
  async function shareHubPayload(payload) {
    try {
      if (navigator.share) await navigator.share({ title: payload.title, url: payload.url });
      else await copyText(payload.url, "تم نسخ رابط المشاركة");
    } catch (e) {
      if (e?.name !== "AbortError") showToast("تعذّرت المشاركة الآن");
    }
  }
  function setIndexPlaybackBoundary(stop) {
    detachQueue();
    if (stop) playback.repeatMode = "off";
    playback.continuousStopRef = stop || null;
  }
  async function playSurahFromHub(s, closeHub) {
    s = Number(s) || 1;
    if (!navigator.onLine && !await ensureOfflinePlaybackReciter(s, { chooseWhenMultiple: true })) return;
    setIndexPlaybackBoundary(null);
    playback.continuousMode = true;
    storageSet(STORAGE_KEYS.continuous, "1");
    playback.play = { surah: s, from: 1, to: 1, current: 1, repeatAyah: 1, repeatAyahLeft: 1, repeatGroup: 1, repeatGroupLeft: 1, repeatSurah: 1, repeatSurahLeft: 1, speed: playback.play.speed || 1 };
    playback.pendingSurahBasmala = s !== 1 && s !== 9;
    playback.basmalaFallbackTarget = null;
    closeHub();
    const p = Number(reading.chapterMap.get(s)?.pages?.[0] || 1);
    await go(p);
    await playCurrent(true);
  }
  function prepareSurahFromDeepLink(s) {
    s = Number(s) || 1;
    setIndexPlaybackBoundary(null);
    playback.continuousMode = true;
    storageSet(STORAGE_KEYS.continuous, "1");
    playback.play = { surah: s, from: 1, to: 1, current: 1, repeatAyah: 1, repeatAyahLeft: 1, repeatGroup: 1, repeatGroupLeft: 1, repeatSurah: 1, repeatSurahLeft: 1, speed: playback.play.speed || 1 };
    playback.pendingSurahBasmala = s !== 1 && s !== 9;
    playback.basmalaFallbackTarget = null;
    updatePlayer();
    showPlayer(true);
    setTimeout(() => showToast(`اضغط تشغيل للاستماع بصوت ${playback.reciter.name}`), 220);
  }
  async function playJuzFromHub(j, closeHub) {
    if (isSurahOnly()) {
      showToast("تشغيل الجزء يحتاج قارئاً يدعم تحديد الآيات. يمكنك اختيار سورة كاملة بهذا الصوت.");
      return;
    }
    j = Math.max(1, Math.min(30, Number(j) || 1));
    const start = LOCAL_HIZB_QUARTERS[(j - 1) * 8];
    const next = j < 30 ? LOCAL_HIZB_QUARTERS[j * 8] : null;
    const stop = next ? previousAyahRef(Number(next[0]), Number(next[1])) : { s: 114, a: maxAyah(114) };
    setIndexPlaybackBoundary(stop);
    playback.continuousMode = true;
    storageSet(STORAGE_KEYS.continuous, "1");
    playback.play = { surah: Number(start[0]), from: Number(start[1]), to: Number(start[1]), current: Number(start[1]), repeatAyah: 1, repeatAyahLeft: 1, repeatGroup: 1, repeatGroupLeft: 1, repeatSurah: 1, repeatSurahLeft: 1, speed: playback.play.speed || 1 };
    closeHub();
    await go(Number(start[2]));
    await playCurrent(true);
  }
  function openQuranHubMenu(closeHub) {
    const dark = document.documentElement.dataset.theme === "dark";
    const themeIcon = dark ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.5 1.5M17.6 17.6l1.5 1.5M2 12h2M20 12h2M4.9 19.1l1.5-1.5M17.6 6.4l1.5-1.5"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9Z"/></svg>';
    const arrow = '<span class="quran-option-arrow" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m14 6-6 6 6 6"/></svg></span>';
    const b = sheet("قائمة الأدوات", `<div class="quran-options-intro">إعدادات سريعة للقارئ</div><div class="quran-hub-menu">
    <button type="button" data-hub="jump"><span class="quran-option-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6h10M5 12h7M5 18h10"/><path d="m16 10 3 2-3 2"/></svg></span><span class="quran-option-copy"><strong>انتقل إلى</strong><small>سورة وآية</small></span>${arrow}</button>
    <button type="button" data-hub="offline"><span class="quran-option-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M5 19h14"/></svg></span><span class="quran-option-copy"><strong>التنزيل للقراءة دون اتصال</strong><small>اختر ما يعمل على جهازك دون إنترنت</small></span>${arrow}</button>
    <button type="button" data-hub="theme"><span class="quran-option-icon gold">${themeIcon}</span><span class="quran-option-copy"><strong>${dark ? "الوضع النهاري" : "الوضع الليلي"}</strong><small>تغيير مظهر القارئ</small></span>${arrow}</button>
    <button type="button" data-hub="guide"><span class="quran-option-icon gold"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 0 1 5 0c0 1.2-.9 1.8-1.7 2.3-.5.3-.8.7-.8 1.3v.4M12 16.8v.2"/></svg></span><span class="quran-option-copy"><strong>دليل الاستخدام</strong><small>جولة قصيرة في إيماءات القارئ وأدواته</small></span>${arrow}</button>
  </div>`);
    b.querySelector(".sheet")?.classList.add("quran-options-sheet");
    b.querySelector('[data-hub="jump"]').onclick = () => {
      b.remove();
      openReaderJump(closeHub);
    };
    b.querySelector('[data-hub="offline"]').onclick = () => {
      b.remove();
      openDownloads();
    };
    b.querySelector('[data-hub="theme"]').onclick = () => {
      setTheme(dark ? "light" : "dark");
      b.remove();
    };
    b.querySelector('[data-hub="guide"]').onclick = () => {
      b.remove();
      closeHub();
      openGuide();
    };
  }
  var READER_APP_TABS = `<nav class="reader-app-tabs" aria-label="الأقسام" style="--app-tab-i:1"><span class="reader-app-dot" aria-hidden="true"></span>
  <a href="/" data-app-tab="home"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7v11h-6v-6h-6v6H3Z"/></svg><span data-label="الرئيسية">الرئيسية</span></a>
  <a href="/quran-index/" aria-current="page" data-app-tab="quran"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v15M3 4c4-1 6 0 9 2 3-2 5-3 9-2v15c-4-1-6 0-9 2-3-2-5-3-9-2Z"/></svg><span data-label="القرآن">القرآن</span></a>
  <a href="/quran-listen/?from=zad" data-app-tab="listen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.6" height="6.6" rx="2"/><rect x="16.4" y="14" width="4.6" height="6.6" rx="2"/></svg><span data-label="التلاوة">التلاوة</span></a>
  <a href="/?section=khatmahs" data-app-tab="khatmahs"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 5"/></svg><span data-label="الختمات">الختمات</span></a>
  <a href="/?section=prayer" data-app-tab="prayer"><svg viewBox="0 0 25 24" aria-hidden="true"><path d="M9.15 9C5.68 5.5 11.01 3.75 12.5 2c1.49 1.75 6.82 3.5 3.35 7Z"/><path d="M18.5 12v-1c0-1.5-.5-2-2-2h-8c-1.5 0-2 .5-2 2v1"/><path d="M17.5 12h-10c-2.5 0-3 .5-3 3v4c0 2.5.5 3 3 3h10c2.5 0 3-.5 3-3v-4c0-2.5-.5-3-3-3Z"/><path d="M10 22v-3c0-3 2.5-4 2.5-4s2.5 1 2.5 4v3"/></svg><span data-label="المواقيت">المواقيت</span></a>
</nav>`;
  var SURAH_COLUMN_HEAD = `<div class="quran-index-row quran-index-row-with-actions quran-index-colhead" aria-hidden="true"><span class="quran-index-surah-num"></span><span class="quran-index-row-main"><span class="quran-index-main">السورة</span><span class="quran-index-page">الصفحة</span></span><span class="quran-index-actions"><span class="quran-index-action">تشغيل</span><span class="quran-index-action">مشاركة</span><span class="quran-index-action">تنزيل</span></span></div>`;
  var JUZ_COLUMN_HEAD = `<div class="juz-accordion-head-v80 quran-index-colhead" aria-hidden="true"><span class="juz-accordion-head-main"><span class="juz-accordion-title">الجزء</span><span></span></span><span class="quran-index-actions"><span class="quran-index-action">تشغيل</span><span class="quran-index-action">مشاركة</span></span></div>`;
  function openQuranIndex(initialTab = "s", options = {}) {
    document.querySelector(".quran-index")?.remove();
    const homeMode = !!options.home, fromReader = !homeMode;
    if (homeMode) saveReaderSurface("quran-home", { tab: initialTab });
    const panel = document.createElement("section");
    panel.className = "quran-index";
    panel.setAttribute("aria-label", "القرآن العظيم");
    panel.dataset.homeMode = homeMode ? "1" : "0";
    const firstIcon = homeMode ? '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="m19.648 5.437-.659-1.043c-.364-.577-.546-.866-.785-.892-.238-.027-.505.247-1.038.795-1.722 1.77-3.444 1.508-5.166 4.691-1.722-3.183-3.444-2.921-5.166-4.691-.533-.548-.8-.822-1.038-.795-.239.026-.421.315-.785.892l-.658 1.043c-.255.402-.382.604-.347.816.034.212.217.357.584.647l6.182 4.898c.591.468.887.702 1.228.702s.637-.234 1.228-.702L19.41 6.9c.367-.29.55-.435.584-.647.035-.212-.092-.414-.346-.816M22 8.5l-16 12v-4.696M2 8.5l16 12v-4.696"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l7 7-7 7"/></svg>';
    panel.innerHTML = `<div class="quran-index-head"><div class="quran-index-title">القرآن العظيم</div><div class="quran-index-head-actions"><button class="quran-index-head-action" type="button" data-hub-action="resume" aria-label="${homeMode ? "متابعة القراءة" : "العودة إلى المصحف"}">${firstIcon}</button><button class="quran-index-head-action" type="button" data-hub-action="search" aria-label="البحث"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg></button><button class="quran-index-head-action" type="button" data-hub-action="more" aria-label="قائمة الأدوات"><svg viewBox="0 0 24 24" aria-hidden="true" class="quran-more-icon"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></svg></button></div></div>
    <div class="quran-index-tabs" role="tablist"><button class="quran-index-tab active" type="button" data-tab="s">السور</button><button class="quran-index-tab" type="button" data-tab="j">الأجزاء</button><button class="quran-index-tab" type="button" data-tab="m">الانتقال إلى</button></div>
    <div class="quran-index-viewport" id="quranIndexViewport"><div class="quran-index-track" id="quranIndexTrack"><div class="quran-index-pane" data-pane="m"><div class="quran-index-scroll quran-index-bookmarks" id="quranBookmarkList"></div></div><div class="quran-index-pane" data-pane="j">${JUZ_COLUMN_HEAD}<div class="quran-index-scroll quran-index-juz-list" id="quranJuzList"></div></div><div class="quran-index-pane" data-pane="s">${SURAH_COLUMN_HEAD}<div class="quran-index-scroll" id="quranSurahList"></div></div></div></div>${READER_APP_TABS}`;
    document.body.appendChild(panel);
    const surahHost = panel.querySelector("#quranSurahList"), juzHost = panel.querySelector("#quranJuzList"), bookmarkHost = panel.querySelector("#quranBookmarkList");
    const viewport = panel.querySelector("#quranIndexViewport"), slider = panel.querySelector("#quranIndexTrack");
    let alive = true, activeTab = "", ix = 0, iy = 0;
    const close = () => {
      alive = false;
      panel.remove();
    };
    const leaveHubForReader = () => {
      if (!reading.readerBooted) loading.classList.remove("hide");
      reading.readerReturnToListen = false;
      enterReaderSurface({ consumeTarget: true, fromHome: homeMode });
      close();
    };
    panel.querySelector('[data-app-tab="quran"]')?.addEventListener("click", (e) => {
      e.preventDefault();
      setTab("s");
    });
    panel.querySelector('[data-app-tab="listen"]')?.addEventListener("click", (e) => {
      e.preventDefault();
      close();
      openListenPage();
    });
    const appTabs = panel.querySelector(".reader-app-tabs");
    appTabs?.querySelectorAll("a[data-app-tab]:not([data-app-tab=quran]):not([data-app-tab=listen])").forEach((link) => link.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      e.preventDefault();
      const links = [...appTabs.querySelectorAll("a[data-app-tab]")];
      links.forEach((a) => a === link ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
      appTabs.style.setProperty("--app-tab-i", String(links.indexOf(link)));
      const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      setTimeout(() => {
        location.href = link.getAttribute("href");
      }, still ? 0 : 280);
    }));
    panel.querySelector('[data-hub-action="resume"]').onclick = leaveHubForReader;
    panel.querySelector('[data-hub-action="search"]').onclick = openQuranSearch;
    panel.querySelector('[data-hub-action="more"]').onclick = () => openQuranHubMenu(leaveHubForReader);
    const currentJuz = () => juzForPage(reading.currentPage);
    function centerIndexItem(host, item) {
      if (!host || !item) return;
      requestAnimationFrame(() => {
        if (!alive || !host.isConnected || !item.isConnected) return;
        const hr = host.getBoundingClientRect(), ir = item.getBoundingClientRect(), delta = ir.top - hr.top - (host.clientHeight - ir.height) / 2;
        host.scrollTop = Math.max(0, host.scrollTop + delta);
      });
    }
    function drawSurahs() {
      if (surahHost.dataset.ready === "1") return;
      const frag = document.createDocumentFragment();
      for (const ch of reading.qcfMeta?.chapters || []) {
        const start = Number(ch.pages?.[0] || 1), end = Number(ch.pages?.[1] || start), isCurrent = reading.currentPage >= start && reading.currentPage <= end, row = document.createElement("div");
        row.className = "quran-index-row quran-index-row-with-actions" + (isCurrent ? " current" : "");
        row.innerHTML = `<span class="quran-index-surah-num">${ar(ch.id)}</span><button class="quran-index-row-main" type="button"><span class="quran-index-main"><span class="quran-index-name">سورة ${escapeHtml(ch.name_arabic)}</span><span class="quran-index-meta">${revelationArabic(ch.revelation_place)} - ${ar(ch.verses_count)} آية</span></span><span class="quran-index-page">${ar(start)}</span></button><span class="quran-index-actions"><button class="quran-index-action play" type="button" aria-label="تشغيل سورة ${escapeHtml(ch.name_arabic)}">${HUB_PLAY_ICON}</button><button class="quran-index-action share" type="button" aria-label="مشاركة سورة ${escapeHtml(ch.name_arabic)}">${HUB_SHARE_ICON}</button><button class="quran-index-action download" type="button" aria-label="تنزيل سورة ${escapeHtml(ch.name_arabic)} للاستماع دون اتصال">${HUB_DOWNLOAD_ICON}</button></span>`;
        row.querySelector(".quran-index-row-main").onclick = async () => {
          leaveHubForReader();
          await go(start);
        };
        row.querySelector(".play").onclick = () => playSurahFromHub(ch.id, leaveHubForReader);
        row.querySelector(".share").onclick = () => shareHubPayload({ title: `سورة ${ch.name_arabic} | زاد الخير`, url: publicSurahUrl(ch.id) });
        bindSurahDownloadButton(row.querySelector(".download"), ch.id);
        frag.appendChild(row);
      }
      surahHost.appendChild(frag);
      surahHost.dataset.ready = "1";
      const current3 = surahHost.querySelector(".quran-index-row.current");
      if (current3) centerIndexItem(surahHost, current3);
    }
    function createQuarterRow(info) {
      const key = `${info.surah}:${info.ayah}`, row = document.createElement("button");
      row.type = "button";
      row.className = "quran-index-row quran-index-quarter-row";
      row.dataset.verseKey = key;
      const next = LOCAL_HIZB_QUARTERS[info.rub] || null, nextPage = next ? Number(next[2]) : TOTAL_PAGES + 1;
      if (reading.currentPage >= info.page && reading.currentPage < nextPage) row.classList.add("current");
      const ringClass = info.phase === 0 ? "start" : `q${info.phase}`, cached = indexExcerptCache[key] || "";
      row.innerHTML = `<span class="hizb-ring ${ringClass}">${info.phase === 0 ? ar(info.hizb) : ""}</span><span class="quran-index-main"><span class="quran-index-quarter-title ${cached ? "" : "index-excerpt-placeholder"}" data-excerpt>${escapeHtml(cached || "بداية ربع الحزب")}</span><span class="quran-index-meta">سورة ${escapeHtml(reading.chapterMap.get(info.surah)?.name_arabic || ar(info.surah))}، آية ${ar(info.ayah)}</span></span><span class="quran-index-page">${ar(info.page)}</span>`;
      row.onclick = async () => {
        leaveHubForReader();
        await go(info.page);
        await ensurePage(info.page);
        const a = document.querySelector(`.page[data-page="${info.page}"] .verse-segment[data-key="${key}"]`);
        if (a) selectVerse(key, a, true);
      };
      return row;
    }
    function enrichQuarterRows(rows) {
      const work = async () => {
        for (const row of rows) {
          if (!alive || !row.isConnected) break;
          const key = row.dataset.verseKey;
          if (indexExcerptCache[key]) continue;
          const info = row._quarterInfo, target = row.querySelector("[data-excerpt]");
          try {
            const txt = await verseExcerptForIndex(key, info.page);
            if (txt && alive && target && target.isConnected) {
              target.textContent = txt;
              target.classList.remove("index-excerpt-placeholder");
            }
          } catch (_) {
          }
        }
      };
      if ("requestIdleCallback" in window) requestIdleCallback(() => work(), { timeout: 700 });
      else setTimeout(work, 40);
    }
    function toggleJuz(section, force) {
      const open = typeof force === "boolean" ? force : !section.classList.contains("open");
      section.classList.toggle("open", open);
      section.querySelector(".juz-accordion-head-main").setAttribute("aria-expanded", open ? "true" : "false");
      const inner = section.querySelector(".juz-accordion-body-inner");
      if (!open) {
        setTimeout(() => {
          if (!section.classList.contains("open")) {
            inner.replaceChildren();
            delete inner.dataset.ready;
          }
        }, 280);
        return;
      }
      if (inner.dataset.ready === "1") return;
      const j = Number(section.dataset.juz), rows = [], frag = document.createDocumentFragment();
      for (const info of localQuarterRowsForJuz(j)) {
        const row = createQuarterRow(info);
        row._quarterInfo = info;
        rows.push(row);
        frag.appendChild(row);
      }
      inner.appendChild(frag);
      inner.dataset.ready = "1";
      enrichQuarterRows(rows);
    }
    function drawJuz() {
      if (juzHost.dataset.ready === "1") return;
      const frag = document.createDocumentFragment(), cur = currentJuz();
      for (let j = 1; j <= 30; j++) {
        const [from, to] = JUZ_PAGES[j - 1], section = document.createElement("section");
        section.className = "juz-accordion";
        section.dataset.juz = j;
        const head = document.createElement("div");
        head.className = "juz-accordion-head-v80" + (j === cur ? " current" : "");
        head.innerHTML = `<button type="button" class="juz-accordion-head-main" aria-expanded="false"><span class="juz-accordion-title"><b>الجزء ${ar(j)}</b><small>الصفحات ${ar(from)}–${ar(to)}</small></span><span class="juz-accordion-chevron" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></span></button><span class="quran-index-actions"><button class="quran-index-action play" type="button" aria-label="تشغيل الجزء ${ar(j)}">${HUB_PLAY_ICON}</button><button class="quran-index-action share" type="button" aria-label="مشاركة الجزء ${ar(j)}">${HUB_SHARE_ICON}</button></span>`;
        const body = document.createElement("div");
        body.className = "juz-accordion-body";
        body.innerHTML = '<div class="juz-accordion-body-inner"></div>';
        head.querySelector(".juz-accordion-head-main").onclick = () => toggleJuz(section);
        head.querySelector(".play").onclick = () => playJuzFromHub(j, leaveHubForReader);
        head.querySelector(".share").onclick = () => shareHubPayload({ title: `الجزء ${ar(j)} | زاد الخير`, url: publicJuzUrl(j) });
        section.append(head, body);
        frag.appendChild(section);
      }
      juzHost.appendChild(frag);
      juzHost.dataset.ready = "1";
      const current3 = juzHost.querySelector(".juz-accordion-head-v80.current");
      if (current3) centerIndexItem(juzHost, current3);
    }
    async function drawBookmarks() {
      if (bookmarkHost.dataset.ready === "1") return;
      bookmarkHost.dataset.ready = "1";
      bookmarkHost.innerHTML = '<div class="quran-bookmark-empty">تحميل المواضع…</div>';
      const recent = loadList(STORAGE_KEYS.recentVisits).slice(0, RECENT_VISITS_LIMIT), pagesList = loadPageBookmarks(), groups = [];
      for (const [name, kind, items] of [["آخر الزيارات", "recent", recent], ["العلامات", "page", pagesList]]) {
        const rows = [];
        for (const x of items) {
          const info = await pageDisplayInfo(x.page), mk = MARK_KINDS.find(([k]) => k === x.kind);
          rows.push({ kind, mark: x.kind, page: info.page, title: mk ? `${mk[1]}: سورة ${info.sname}` : `سورة ${info.sname}`, meta: `الصفحة ${ar(info.page)}، الجزء ${ar(info.juz)}` });
        }
        groups.push({ name, kind, rows });
      }
      const st = stopMark(), stopInfo = st ? await pageDisplayInfo(Number(st.page)) : null;
      if (!alive) return;
      bookmarkHost.replaceChildren();
      if (st && stopInfo) {
        const v = verseParts(st.ayah), sec = document.createElement("section");
        sec.className = "quran-bookmark-group ref-stop";
        sec.innerHTML = "<h4>علامة التوقف</h4>";
        const row = document.createElement("div");
        row.className = "quran-bookmark-row";
        row.innerHTML = `<button type="button" class="quran-bookmark-open"><b>${stopRing}سورة ${escapeHtml(v.sname)} · الآية ${ar(shownAyah(v.s, v.a))}</b><small>الصفحة ${ar(stopInfo.page)}، الجزء ${ar(stopInfo.juz)}</small></button><button type="button" class="quran-bookmark-del" aria-label="إزالة علامة التوقف">×</button>`;
        row.querySelector(".quran-bookmark-open").onclick = () => {
          leaveHubForReader();
          openStopMark();
        };
        row.querySelector(".quran-bookmark-del").onclick = () => {
          setStopMark(null);
          bookmarkHost.dataset.ready = "";
          drawBookmarks();
          showToast("أُزيلت علامة التوقف");
        };
        sec.appendChild(row);
        bookmarkHost.appendChild(sec);
      }
      const marks2 = allMarks();
      let marksSec = null;
      if (marks2.length) {
        const sec = document.createElement("section");
        sec.className = "quran-bookmark-group ref-marks";
        sec.innerHTML = `<h4>تظليلاتي وتعليقاتي</h4>`;
        for (const m of marks2) {
          const v = m.k ? verseParts(m.k) : null;
          const row = document.createElement("div");
          row.className = "quran-bookmark-row hz-row";
          row.innerHTML = `<button type="button" class="quran-bookmark-open"><b>${m.c ? `<i class="hz-sw hz-c${m.c}"></i>` : ""}<span class="hz-row-word">${escapeHtml(m.w || "")}</span>${v ? `<span class="hz-row-ref">سورة ${escapeHtml(v.sname)} · الآية ${ar(shownAyah(v.s, v.a))}</span>` : ""}</b>${m.n ? `<small>${escapeHtml(m.n.length > 90 ? m.n.slice(0, 90) + "…" : m.n)}</small>` : ""}</button>`;
          row.querySelector(".quran-bookmark-open").onclick = async () => {
            leaveHubForReader();
            if (m.p) await go(m.p);
            if (m.n) {
              const el3 = document.querySelector(`.page[data-page="${m.p}"] [data-gi="${m.gi}"]`);
              openNote(m.gi, el3);
            }
          };
          sec.appendChild(row);
        }
        marksSec = sec;
      }
      for (const { name, kind, rows } of groups) {
        const sec = document.createElement("section");
        sec.className = `quran-bookmark-group ${kind === "recent" ? "ref-recent" : "ref-pages"}`;
        sec.innerHTML = `<h4>${name}</h4>`;
        if (!rows.length) sec.insertAdjacentHTML("beforeend", `<div class="quran-bookmark-empty">${kind === "recent" ? "ستظهر هنا مواضع آخر زياراتك." : "لحفظ موضعك، اضغط «أضف علامة» من أدوات القراءة."}</div>`);
        for (const item of rows) {
          const row = document.createElement("div");
          row.className = "quran-bookmark-row";
          row.innerHTML = `<button type="button" class="quran-bookmark-open"><b>${item.mark ? `<svg class="mk-ribbon mk-${item.mark}" viewBox="0 0 24 32" aria-hidden="true"><path d="M3 0h18v30l-9-6-9 6Z"/></svg>` : ""}${escapeHtml(item.title)}</b><small>${escapeHtml(item.meta)}</small></button>${kind === "recent" ? "" : `<button type="button" class="quran-bookmark-del" aria-label="إزالة ${escapeHtml(MARK_KINDS.find(([k]) => k === item.mark)?.[1] || "العلامة")} من الصفحة ${ar(item.page)}">×</button>`}`;
          row.querySelector(".quran-bookmark-open").onclick = async () => {
            leaveHubForReader();
            await go(item.page);
          };
          const del = row.querySelector(".quran-bookmark-del");
          if (del) del.onclick = () => {
            if (setPageBookmark(item.page, false, item.mark)) {
              bookmarkHost.dataset.ready = "";
              drawBookmarks();
              showToast("أُزيلت العلامة");
            }
          };
          sec.appendChild(row);
        }
        bookmarkHost.appendChild(sec);
      }
      if (marksSec) bookmarkHost.appendChild(marksSec);
    }
    function setTab(kind) {
      if (!["s", "j", "m"].includes(kind) || kind === activeTab) return;
      activeTab = kind;
      if (homeMode) saveReaderSurface("quran-home", { tab: kind });
      panel.querySelectorAll(".quran-index-tab").forEach((x) => x.classList.toggle("active", x.dataset.tab === kind));
      slider.style.transform = kind === "s" ? "translate3d(-66.666666%,0,0)" : kind === "j" ? "translate3d(-33.333333%,0,0)" : "translate3d(0,0,0)";
      if (kind === "s") drawSurahs();
      else if (kind === "j") drawJuz();
      else drawBookmarks();
      viewport.scrollLeft = 0;
    }
    panel.querySelectorAll(".quran-index-tab").forEach((x) => x.onclick = () => setTab(x.dataset.tab));
    viewport.addEventListener("pointerdown", (e) => {
      ix = e.clientX;
      iy = e.clientY;
    }, { passive: true });
    viewport.addEventListener("pointerup", (e) => {
      const dx = e.clientX - ix, dy = e.clientY - iy;
      if (Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
      if (activeTab === "s" && dx > 0) setTab("j");
      else if (activeTab === "j" && dx > 0) setTab("m");
      else if (activeTab === "m" && dx < 0) setTab("j");
      else if (activeTab === "j" && dx < 0) setTab("s");
    }, { passive: true });
    setTab(["s", "j", "m"].includes(initialTab) ? initialTab : "s");
  }
  function initLibrary() {
    if (!Array.isArray(quranSearchIndex)) quranSearchIndex = null;
    document.getElementById("quranHomeBtn").onclick = () => openQuranIndex("s", { home: false });
  }

  // src/reader/reader-config.mjs
  var MUSHAF_VERSION = true ? "efc0078fccf3" : "dev";
  var MUSHAF_Q = "?v=" + MUSHAF_VERSION;
  var QCF_BASE = "/data/qcf-v4/";
  var PAGE_BASE = QCF_BASE + "pages/";
  var PAGE_SUFFIX = ".json" + MUSHAF_Q;
  var INDEX_URL = QCF_BASE + "index.json" + MUSHAF_Q;
  var VERSE_INDEX_URL = QCF_BASE + "verses.json" + MUSHAF_Q;
  var QCF_FONT_BASE = "/fonts/qcf-v4/";
  var SURAH_HEADER_GLYPHS = [null, "ﱅ", "ﱆ", "ﱇ", "ﱊ", "ﱋ", "ﱎ", "ﱏ", "ﱑ", "ﱒ", "ﱓ", "ﱕ", "ﱖ", "ﱘ", "ﱚ", "ﱛ", "ﱜ", "ﱝ", "ﱞ", "ﱡ", "ﱢ", "ﱤ", "ﭑ", "ﭒ", "ﭔ", "ﭕ", "ﭗ", "ﭘ", "ﭚ", "ﭛ", "ﭝ", "ﭞ", "ﭠ", "ﭡ", "ﭣ", "ﭤ", "ﭦ", "ﭧ", "ﭩ", "ﭪ", "ﭬ", "ﭭ", "ﭯ", "ﭰ", "ﭲ", "ﭳ", "ﭵ", "ﭶ", "ﭸ", "ﭹ", "ﭻ", "ﭼ", "ﭾ", "ﭿ", "ﮁ", "ﮂ", "ﮄ", "ﮅ", "ﮇ", "ﮈ", "ﮊ", "ﮋ", "ﮍ", "ﮎ", "ﮐ", "ﮑ", "ﮓ", "ﮔ", "ﮖ", "ﮗ", "ﮙ", "ﮚ", "ﮜ", "ﮝ", "ﮟ", "ﮠ", "ﮢ", "ﮣ", "ﮥ", "ﮦ", "ﮨ", "ﮩ", "ﮫ", "ﮬ", "ﮮ", "ﮯ", "ﮱ", "﮲", "﮴", "﮵", "﮷", "﮸", "﮺", "﮻", "﮽", "﮾", "﯀", "﯁", "ﯓ", "ﯔ", "ﯖ", "ﯗ", "ﯙ", "ﯚ", "ﯜ", "ﯝ", "ﯟ", "ﯠ", "ﯢ", "ﯣ", "ﯥ", "ﯦ", "ﯨ", "ﯩ", "ﯫ"];

  // src/reader/mushaf.mjs
  function validateStaticData() {
    if (TAFSIR_DATASET.surahs !== 114 || TAFSIR_DATASET.ayahs !== 6236 || TAFSIR_DATASET.fadl !== 60) throw new Error("tafsir config integrity");
    validateReciterConfig();
    if (SURAH_HEADER_GLYPHS.length !== 115) throw new Error("surah header map integrity");
    if (JUZ_PAGES.length !== 30) throw new Error("juz page map integrity");
    if (LOCAL_HIZB_QUARTERS.length !== 240) throw new Error("rub al-hizb map integrity");
    let previousEnd = 0;
    for (const [from, to] of JUZ_PAGES) {
      if (from !== previousEnd + 1 || to < from || to > TOTAL_PAGES) throw new Error("juz page continuity");
      previousEnd = to;
    }
    if (previousEnd !== TOTAL_PAGES) throw new Error("juz page coverage");
    let previousPage = 0, hizbStarts = 0, hizbHalves = 0;
    for (let i = 0; i < LOCAL_HIZB_QUARTERS.length; i++) {
      const [surah, ayah, page] = LOCAL_HIZB_QUARTERS[i];
      if (surah < 1 || surah > 114 || ayah < 1 || page < 1 || page > TOTAL_PAGES || page < previousPage) throw new Error("rub al-hizb data integrity");
      if (i % 4 === 0) hizbStarts++;
      if (i % 4 === 2) hizbHalves++;
      previousPage = page;
    }
    if (hizbStarts !== 60 || hizbHalves !== 60) throw new Error("hizb milestone integrity");
  }
  function chapterMapFromMeta(meta) {
    if (!Array.isArray(meta?.chapters) || meta.chapters.length !== 114) return null;
    const map = new Map(meta.chapters.map((x) => [Number(x?.id), x]));
    if (map.size !== 114) return null;
    for (let id = 1; id <= 114; id++) {
      const ch = map.get(id), from = Number(ch?.pages?.[0]), to = Number(ch?.pages?.[1]), verses = Number(ch?.verses_count);
      if (Number(ch?.id) !== id || !ch?.name_arabic || from < 1 || to < from || to > TOTAL_PAGES || verses < 1) return null;
    }
    for (const [surah, ayah] of LOCAL_HIZB_QUARTERS) if (ayah > Number(map.get(surah)?.verses_count || 0)) return null;
    return map;
  }
  function validateMetadataConsistency() {
    const map = chapterMapFromMeta(reading.qcfMeta);
    if (!map) throw new Error("chapter metadata integrity");
    reading.chapterMap = map;
  }
  function buildPageShells() {
    track.innerHTML = Array.from({ length: TOTAL_PAGES }, (_, i) => `<section class="page" data-page="${i + 1}"></section>`).join("");
    track.style.width = TOTAL_PAGES * 100 + "vw";
  }
  async function loadQcfMeta() {
    if (reading.qcfMeta) return reading.qcfMeta;
    const cached = storageJsonGet(STORAGE_KEYS.meta, null), cachedMap = chapterMapFromMeta(cached);
    if (cachedMap) {
      reading.qcfMeta = cached;
      reading.chapterMap = cachedMap;
      return reading.qcfMeta;
    }
    const r = await fetch(INDEX_URL, { cache: "force-cache" });
    if (!r.ok) throw new Error("qcf index");
    const fresh = await r.json(), freshMap = chapterMapFromMeta(fresh);
    if (!freshMap) throw new Error("invalid qcf index");
    reading.qcfMeta = fresh;
    reading.chapterMap = freshMap;
    storageJsonSet(STORAGE_KEYS.meta, reading.qcfMeta);
    return reading.qcfMeta;
  }
  async function loadVerseIndex() {
    if (reading.verseIndex) return reading.verseIndex;
    const cached = storageJsonGet(STORAGE_KEYS.verseIndex, null);
    if (cached && typeof cached === "object" && !Array.isArray(cached)) {
      reading.verseIndex = cached;
      return reading.verseIndex;
    }
    const r = await fetch(VERSE_INDEX_URL, { cache: "force-cache" });
    if (!r.ok) throw new Error("verse index");
    const fresh = await r.json();
    if (!fresh || typeof fresh !== "object" || Array.isArray(fresh)) throw new Error("invalid verse index");
    reading.verseIndex = fresh;
    storageJsonSet(STORAGE_KEYS.verseIndex, reading.verseIndex);
    return reading.verseIndex;
  }
  function qcfFontUrl(name) {
    const n = Number(String(name).slice(7));
    return QCF_FONT_BASE + "p" + n + (n === 328 ? ".woff" : ".woff2") + MUSHAF_Q;
  }
  async function ensureQcfFont(name) {
    if (!name || !/^QCFV4_P\d{3}$/.test(name)) return;
    if (qcfFontLoads.has(name)) return qcfFontLoads.get(name);
    const job2 = (async () => {
      const face = new FontFace(name, `url("${qcfFontUrl(name)}") format("${name === "QCFV4_P328" ? "woff" : "woff2"}")`);
      const loaded = await face.load();
      document.fonts.add(loaded);
      addQcfPalettes(name);
      return loaded;
    })().catch((err) => {
      qcfFontLoads.delete(name);
      throw err;
    });
    qcfFontLoads.set(name, job2);
    return job2;
  }
  function qcfFontReady(name) {
    return !name || qcfFontLoads.has(name) || [...document.fonts].some((f) => f.family === name && f.status !== "error");
  }
  function repairUnfontedPages() {
    document.querySelectorAll('.page[data-loaded="1"]').forEach((root) => {
      if (qcfFontReady(root.dataset.qfont)) return;
      const p = Number(root.dataset.page);
      root.innerHTML = "";
      delete root.dataset.loaded;
      ensurePage(p).catch(() => {
      });
    });
  }
  var QCF_FONT_KEEP = 6;
  function releaseQcfFonts(center) {
    for (const [name, job2] of [...qcfFontLoads]) {
      const p = Number(name.slice(7));
      if (Math.abs(p - center) <= QCF_FONT_KEEP || pageLoads.has(p)) continue;
      qcfFontLoads.delete(name);
      job2.then((face) => {
        if (qcfFontLoads.has(name)) return;
        if (Math.abs(p - reading.currentPage) <= QCF_FONT_KEEP || pageLoads.has(p) || document.querySelector(`.page[data-loaded="1"][data-qfont="${name}"]`)) {
          qcfFontLoads.set(name, job2);
          return;
        }
        document.fonts.delete(face);
        removeQcfPalettes(name);
      }, () => {
      });
    }
  }
  function showToast(m, opt = {}) {
    clearTimeout(toast._t);
    toast.replaceChildren(document.createTextNode(m));
    const act = opt.action && typeof opt.run === "function";
    toast.classList.toggle("has-act", !!act);
    if (act) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "toast-act";
      b.textContent = opt.action;
      b.onclick = () => {
        clearTimeout(toast._t);
        toast.classList.remove("show", "has-act");
        opt.run();
      };
      toast.append(b);
    }
    toast.classList.add("show");
    toast._t = setTimeout(() => toast.classList.remove("show", "has-act"), act ? 4e3 : 1450);
  }
  var readerGuardToken = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  var readerBackGuardReady = false;
  var readerExitPressedAt = 0;
  var readerNativeBack = false;
  var readerExitRearmTimer = null;
  function sameZadReferrer() {
    if (!document.referrer) return false;
    try {
      return new URL(document.referrer).origin === location.origin;
    } catch (_) {
      return false;
    }
  }
  var readerHasAppParent = sameZadReferrer();
  function armReaderBackGuard() {
    clearTimeout(readerExitRearmTimer);
    try {
      if (history.state?.zadReaderGuard === readerGuardToken) {
        readerBackGuardReady = true;
        return;
      }
      history.pushState({ ...history.state, zadReaderGuard: readerGuardToken }, "", location.href);
      readerBackGuardReady = true;
    } catch (_) {
    }
  }
  function closeTopReaderSurface() {
    const own = [...document.querySelectorAll(".riwaya-sheet,.ps-sheet,.reader-menu:not([hidden])")].pop();
    if (own?._close) {
      own._close();
      return true;
    }
    const sheets = [...document.querySelectorAll(".backdrop")];
    if (sheets.length) {
      sheets[sheets.length - 1].remove();
      return true;
    }
    if (menu?.classList?.contains("show")) {
      closeMenu();
      return true;
    }
    const panel = document.querySelector(".quran-index");
    if (panel && panel.dataset.homeMode !== "1") {
      const resumeBtn = panel.querySelector('[data-hub-action="resume"]');
      if (resumeBtn) resumeBtn.click();
      else panel.remove();
      return true;
    }
    return false;
  }
  function confirmReaderExitOrLeave() {
    readerExitPressedAt = Date.now();
    showToast("اضغط الرجوع مرة أخرى للخروج");
    clearTimeout(readerExitRearmTimer);
    readerExitRearmTimer = setTimeout(() => {
      readerExitPressedAt = 0;
      armReaderBackGuard();
    }, 2200);
  }
  function showNotice(m) {
    notice.textContent = m;
    notice.classList.add("show");
    clearTimeout(notice._t);
    notice._t = setTimeout(() => notice.classList.remove("show"), 1500);
  }
  function hideTools() {
    clearTimeout(reading.toolsTimer);
    document.body.classList.add("hidden-tools");
  }
  function showToolsFor(ms = 2800) {
    clearTimeout(reading.toolsTimer);
    document.body.classList.remove("hidden-tools");
    const de = document.documentElement;
    if (de.dataset.tajweed === "on" && (de.dataset.riwaya || "hafs") === "hafs") return;
    reading.toolsTimer = setTimeout(() => {
      if (!menu.classList.contains("show") && !document.querySelector(".backdrop")) hideTools();
    }, ms);
  }
  function normalizeArabic(s) {
    return (s || "").replace(/[\u064B-\u065F\u0670\u06D6-\u06EDـ]/g, "");
  }
  async function fetchPage(p) {
    const r = await fetch(PAGE_BASE + String(p).padStart(3, "0") + PAGE_SUFFIX, { cache: "force-cache" });
    if (!r.ok) throw new Error("page " + p);
    const data = await r.json();
    if (Number(data?.page) !== Number(p) || !Array.isArray(data?.lines)) throw new Error("invalid page " + p);
    return data;
  }
  function touchPageData(p, data) {
    reading.pages.delete(p);
    reading.pages.set(p, data);
    return data;
  }
  function prunePageDataCache(center = reading.currentPage) {
    if (reading.pages.size <= PAGE_DATA_CACHE_LIMIT) return;
    const protectedPages = new Set([center - 2, center - 1, center, center + 1, center + 2].filter((x) => x >= 1 && x <= TOTAL_PAGES));
    for (const p of [...reading.pages.keys()]) {
      if (reading.pages.size <= PAGE_DATA_CACHE_LIMIT) break;
      if (!protectedPages.has(p)) reading.pages.delete(p);
    }
  }
  async function getPageData(p) {
    p = Number(p);
    if (!Number.isFinite(p) || p < 1 || p > TOTAL_PAGES) return null;
    if (reading.pages.has(p)) return touchPageData(p, reading.pages.get(p));
    if (pageDataLoads.has(p)) return pageDataLoads.get(p);
    const job2 = fetchPage(p).then((data) => {
      touchPageData(p, data);
      prunePageDataCache();
      return data;
    }).finally(() => pageDataLoads.delete(p));
    pageDataLoads.set(p, job2);
    return job2;
  }
  function surahIdFromPageData(data) {
    const direct = Number(data?.surahs?.[0]?.id || data?.surahs?.[0]?.number || data?.surahs?.[0]?.surah_number);
    if (direct) return direct;
    const name = data?.surahs?.[0]?.name_arabic;
    if (name) {
      for (const [id, ch] of reading.chapterMap) if (ch?.name_arabic === name) return Number(id);
    }
    for (const line of data?.lines || []) for (const w of line.words || []) if (w.verse_key) return Number(w.verse_key.split(":")[0]);
    return 1;
  }
  function surahIdFromMetaPage(p) {
    p = Number(p);
    let best = 1, bestStart = 0;
    for (const [id, ch] of reading.chapterMap) {
      const from = Number(ch?.pages?.[0]), to = Number(ch?.pages?.[1]);
      if (from <= p && p <= to && from >= bestStart) {
        best = Number(id);
        bestStart = from;
      }
    }
    return best;
  }
  async function pageDisplayInfo(p) {
    p = Number(p);
    let data = reading.pages.get(p) || null;
    if (!data) try {
      data = await getPageData(p);
    } catch (_) {
    }
    const sid = data ? surahIdFromPageData(data) : surahIdFromMetaPage(p);
    return { page: p, juz: juzForPage(p), surah: sid, sname: reading.chapterMap.get(sid)?.name_arabic || data?.surahs?.[0]?.name_arabic || "" };
  }
  async function ensurePage(p) {
    p = Number(p);
    if (!Number.isFinite(p) || p < 1 || p > TOTAL_PAGES) return null;
    const root = document.querySelector(`.page[data-page="${p}"]`);
    if (root?.dataset.loaded === "1" && reading.pages.has(p)) return touchPageData(p, reading.pages.get(p));
    if (pageLoads.has(p)) return pageLoads.get(p);
    const job2 = (async () => {
      const data = await getPageData(p);
      const engine = activeEngine();
      const prepared = await engine.prepare(p, data);
      renderPage(data, engine, prepared);
      return data;
    })().finally(() => pageLoads.delete(p));
    pageLoads.set(p, job2);
    return job2;
  }
  async function prefetchAround(p) {
    const jobs = [p - 1, p + 1].filter((x) => x >= 1 && x <= TOTAL_PAGES).map((x) => ensurePage(x).catch(() => null));
    await Promise.all(jobs);
  }
  function trimPageDom(center) {
    if (center !== reading.currentPage) return;
    document.querySelectorAll('.page[data-loaded="1"]').forEach((root) => {
      const p = Number(root.dataset.page);
      if (Math.abs(p - center) > 2) {
        root.innerHTML = "";
        delete root.dataset.loaded;
      }
    });
    prunePageDataCache(center);
    releaseQcfFonts(center);
  }
  async function getVersePage(k) {
    try {
      const idx = await loadVerseIndex(), p = Number(idx?.[k]?.page);
      return p >= 1 && p <= TOTAL_PAGES ? p : null;
    } catch (_) {
      return null;
    }
  }
  var PAGE_BOOK = '<svg class="page-book" viewBox="0 0 72 40" aria-hidden="true"><path class="pb-r" d="M36 9c6-4 18-6 31-3v29c-13-3-25-1-31 3"/><path class="pb-l" d="M36 9C30 5 18 3 5 6v29c13-3 25-1 31 3"/></svg>';
  function renderPage(data, engine, prepared) {
    const root = document.querySelector(`.page[data-page="${data.page}"]`);
    const surahId = surahIdFromPageData(data), juz = juzForPage(data.page);
    root.dataset.loaded = "1";
    root.dataset.qfont = data.font || "";
    root.innerHTML = `<div class="page-stage ${data.page <= 2 ? "special" : "full"}">
    <div class="page-meta"><button class="page-meta-link" type="button" data-index-tab="s" aria-label="فتح فهرس السور">سورة ${escapeHtml(reading.chapterMap.get(surahId)?.name_arabic || data.surahs[0]?.name_arabic || "")}</button><button class="page-meta-link" type="button" data-index-tab="j" aria-label="فتح فهرس الأجزاء">الجزء ${ar(juz)}</button></div>
    <div class="mushaf" id="mushaf-${data.page}"></div>
    <div class="page-footer"><button type="button" class="page-no ${data.page % 2 ? "side-r" : "side-l"}" aria-label="الصفحة ${ar(data.page)}، تصفّح الصفحات">${PAGE_BOOK}<span>${ar(data.page)}</span></button></div>
  </div>`;
    root.querySelectorAll(".page-meta-link").forEach((btn) => btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openQuranIndex(btn.dataset.indexTab || "s");
    }));
    decoratePageHeader(root.querySelector(".page-meta"), data.page);
    const host = root.querySelector(".mushaf");
    engine.renderLines(host, prepared, data);
    applyPageLayers(root);
    if (reading.selectedKey) highlightAyah(reading.selectedKey, root);
    renderPageBookmark(root);
    requestAnimationFrame(() => fitPage(data.page));
  }
  var qcfLineEnv = {
    surahName: (sid) => reading.chapterMap.get(sid)?.name_arabic || "",
    headerGlyph: (sid) => reading.surahHeaderReady ? SURAH_HEADER_GLYPHS[sid] : null
  };
  function renderSurahHeaderCanvas(canvas, glyph) {
    if (!canvas || !glyph) return;
    const sample = 260;
    const probe = document.createElement("canvas").getContext("2d");
    probe.font = `${sample}px "QUL_SurahHeader"`;
    probe.textAlign = "left";
    probe.textBaseline = "alphabetic";
    const m = probe.measureText(glyph);
    const left = Number.isFinite(m.actualBoundingBoxLeft) ? m.actualBoundingBoxLeft : 0;
    const right = Number.isFinite(m.actualBoundingBoxRight) ? m.actualBoundingBoxRight : m.width;
    const asc = Number.isFinite(m.actualBoundingBoxAscent) ? m.actualBoundingBoxAscent : sample * 0.72;
    const desc = Number.isFinite(m.actualBoundingBoxDescent) ? m.actualBoundingBoxDescent : sample * 0.18;
    const inkW = Math.max(1, left + right), inkH = Math.max(1, asc + desc);
    const pad4 = Math.max(5, Math.round(sample * 0.025));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = inkW + pad4 * 2, cssH = inkH + pad4 * 2;
    canvas.width = Math.ceil(cssW * dpr);
    canvas.height = Math.ceil(cssH * dpr);
    canvas.style.aspectRatio = `${cssW}/${cssH}`;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = `${sample}px "QUL_SurahHeader"`;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(glyph, pad4 + left, pad4 + asc);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--surah-banner").trim() || "#55766D";
    ctx.fillRect(0, 0, cssW, cssH);
    ctx.globalCompositeOperation = "source-over";
  }
  var surahAspectCache = /* @__PURE__ */ new Map();
  function surahGlyphAspect(glyph) {
    if (surahAspectCache.has(glyph)) return surahAspectCache.get(glyph);
    const sample = 260;
    const probe = document.createElement("canvas").getContext("2d");
    probe.font = `${sample}px "QUL_SurahHeader"`;
    probe.textAlign = "left";
    probe.textBaseline = "alphabetic";
    const m = probe.measureText(glyph);
    const left = Number.isFinite(m.actualBoundingBoxLeft) ? m.actualBoundingBoxLeft : 0;
    const right = Number.isFinite(m.actualBoundingBoxRight) ? m.actualBoundingBoxRight : m.width;
    const asc = Number.isFinite(m.actualBoundingBoxAscent) ? m.actualBoundingBoxAscent : sample * 0.72;
    const desc = Number.isFinite(m.actualBoundingBoxDescent) ? m.actualBoundingBoxDescent : sample * 0.18;
    const pad4 = Math.max(5, Math.round(sample * 0.025));
    const w = Math.max(1, left + right) + pad4 * 2, h = Math.max(1, asc + desc) + pad4 * 2;
    const aspect = w / h;
    let ready2 = reading.surahHeaderReady;
    try {
      if (ready2 && document.fonts) ready2 = document.fonts.check(`${sample}px "QUL_SurahHeader"`, glyph);
    } catch (e) {
    }
    if (ready2 && aspect > 0) surahAspectCache.set(glyph, aspect);
    return aspect;
  }
  function initMushaf() {
    document.addEventListener("click", (e) => {
      if (!e.target.closest?.(".page-no")) return;
      e.stopPropagation();
      e.preventDefault();
      openPageScrubber();
    }, true);
    window.addEventListener("online", repairUnfontedPages);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && navigator.onLine) repairUnfontedPages();
    });
    window.addEventListener("popstate", () => {
      if (readerNativeBack) {
        readerNativeBack = false;
        return;
      }
      readerBackGuardReady = false;
      if (closeTopReaderSurface()) {
        armReaderBackGuard();
        return;
      }
      const homePanel = document.querySelector('.quran-index[data-home-mode="1"],.zad-listen');
      if (homePanel) {
        if (readerHasAppParent) {
          readerNativeBack = true;
          history.back();
          return;
        }
        if (readerEntryParams().fromZad) {
          location.href = zadReturnUrl();
          return;
        }
        confirmReaderExitOrLeave();
        return;
      }
      if (reading.readerReturnToListen) {
        openListenPage();
        armReaderBackGuard();
        return;
      }
      if (reading.readerReturnToQuranHome) {
        openQuranIndex("s", { home: true });
        armReaderBackGuard();
        return;
      }
      if (readerHasAppParent) {
        readerNativeBack = true;
        history.back();
        return;
      }
      confirmReaderExitOrLeave();
    });
    queueMicrotask(armReaderBackGuard);
    registerEngine({
      id: "qcf",
      prepare: async (p, data) => {
        await Promise.all([ensureQcfFont(data.font), loadWordIndex()]);
        return data;
      },
      renderLines: (host, prepared) => qcfRenderLines(host, prepared, {
        ...qcfLineEnv,
        wordGi: (page, lineNo, w) => wordGiAt(page, lineNo - 1, prepared.lines[lineNo - 1].words.indexOf(w))
      })
    });
    registerEngine(createDigitalKhattEngine({
      qcfPrepare: (p, data) => Promise.all([ensureQcfFont(data.font), loadWordIndex()]),
      qcfRender: (host, data) => qcfRenderLines(host, data, qcfLineEnv),
      riwaya
    }));
    initRiwaya();
    addPageLayer("marks", decorateMarks);
    onMarksChange(() => refreshPageLayer("marks"));
    onEngineChange(() => {
      document.querySelectorAll('.page[data-loaded="1"]').forEach((root) => {
        root.innerHTML = "";
        delete root.dataset.loaded;
      });
      return ensurePage(reading.currentPage).then(() => prefetchAround(reading.currentPage));
    });
  }

  // src/reader/gharib.mjs
  var KEY6 = "zad:gharib";
  var GHARIB_SOURCE = "السراج في بيان غريب القرآن — محمد بن عبد العزيز الخضيري";
  var byPage2 = /* @__PURE__ */ new Map();
  var wanted = () => storageGet(KEY6, "1") !== "0";
  var tajweedOn = () => document.documentElement.dataset.tajweed === "on";
  var gharibOn = () => wanted() && !tajweedOn();
  var isHafs = () => {
    const r = document.documentElement.dataset.riwaya;
    return !r || r === "hafs";
  };
  async function pageData(page) {
    if (byPage2.has(page)) return byPage2.get(page);
    const d = await gharibPage(page);
    if (!d) return null;
    const byGi = /* @__PURE__ */ new Map();
    d.items.forEach((it, i) => {
      for (let g2 = it[0]; g2 <= it[1]; g2++) byGi.set(g2, { i, from: it[0], to: it[1], text: it[2], meaning: it[3], ayah: it[4] });
    });
    const v = { items: d.items, byGi };
    byPage2.set(page, v);
    return v;
  }
  function gharibAt(page, gi) {
    if (!gharibOn() || !isHafs() || gi == null) return null;
    return byPage2.get(Number(page))?.byGi.get(gi) || null;
  }
  async function gharibOfPage(page) {
    const d = await pageData(Number(page));
    return d ? d.items.map((it) => ({ from: it[0], to: it[1], text: it[2], meaning: it[3], ayah: it[4] })) : [];
  }
  function ensureFilters() {
    if (document.getElementById("zk-gharib")) return;
    const box = document.createElement("div");
    box.setAttribute("aria-hidden", "true");
    box.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
    box.innerHTML = `<svg width="0" height="0"><filter id="zk-gharib" color-interpolation-filters="sRGB"><feFlood flood-color="#96702D"/><feComposite in2="SourceAlpha" operator="in"/></filter><filter id="zk-gharib-d" color-interpolation-filters="sRGB"><feFlood flood-color="#E4C980"/><feComposite in2="SourceAlpha" operator="in"/></filter></svg>`;
    document.body.append(box);
  }
  async function decorateGharib(root) {
    const page = Number(root?.dataset.page);
    const clear = () => root.querySelectorAll(".word.gharib").forEach((w) => w.classList.remove("gharib"));
    if (!page || !gharibOn() || !isHafs()) {
      clear();
      return;
    }
    const d = await pageData(page);
    if (!d || !root.isConnected || root.dataset.loaded !== "1") return;
    ensureFilters();
    clear();
    for (const w of root.querySelectorAll(".word[data-gi]")) {
      if (!d.byGi.has(Number(w.dataset.gi))) continue;
      w.dataset.ink = w.textContent;
      w.classList.add("gharib");
    }
  }
  addPageLayer("gharib", decorateGharib);
  var decorateAll = () => refreshPageLayer("gharib");
  function syncButton() {
    const b = document.getElementById("gharibBtn");
    if (b) {
      const on = gharibOn();
      b.setAttribute("aria-pressed", String(on));
      b.classList.toggle("active", on);
    }
  }
  function initGharib() {
    const b = document.getElementById("gharibBtn");
    if (b) b.onclick = () => {
      if (!isHafs()) {
        showToast("معاني الغريب لرواية حفص فقط");
        return;
      }
      const on = !gharibOn();
      storageSet(KEY6, on ? "1" : "0");
      if (on && tajweedOn()) document.getElementById("tajweedBtn")?.click();
      syncButton();
      decorateAll();
      showToast(on ? "تم إظهار معاني الكلمات" : "تم إخفاء معاني الكلمات");
    };
    syncButton();
    let was = tajweedOn();
    new MutationObserver(() => {
      if (tajweedOn() === was) return;
      was = tajweedOn();
      syncButton();
      decorateAll();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-tajweed"] });
  }

  // src/reader/reader-menu.mjs
  function openReaderMenu() {
    const m = document.getElementById("readerMenu");
    if (!m || !m.hidden) return;
    m.hidden = false;
    requestAnimationFrame(() => m.classList.add("in"));
  }
  function closeReaderMenu() {
    const m = document.getElementById("readerMenu");
    if (!m || m.hidden) return;
    m.classList.remove("in");
    m.hidden = true;
  }
  function initReaderMenu() {
    const m = document.getElementById("readerMenu");
    if (!m) return;
    m._close = closeReaderMenu;
    document.getElementById("readerMenuBtn").onclick = openReaderMenu;
    m.addEventListener("click", (e) => {
      if (e.target === m || e.target.closest("[data-rm-close]")) {
        closeReaderMenu();
        return;
      }
      const row = e.target.closest(".rm-row[data-rm-for]");
      if (row && !e.target.closest(".rm-sw")) document.getElementById(row.dataset.rmFor)?.click();
    });
    for (const id of ["jumpBookmarkBtn", "autoReadBtn", "memorizeBtn", "guideBtn"]) document.getElementById(id)?.addEventListener("click", closeReaderMenu, { capture: true });
    const dl = document.getElementById("readerDownloadsBtn");
    if (dl) dl.onclick = () => {
      closeReaderMenu();
      openDownloads();
    };
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeReaderMenu();
    });
  }

  // src/reader/auto-read.mjs
  var MINUTES = [10, 12, 15, 18, 20, 25, 30, 35, 40, 45, 50, 60];
  var PAGES_PER_JUZ = 20;
  var MINUTES_KEY = "zad:auto-read-minutes";
  var ar2 = (n) => n.toLocaleString("ar-EG");
  var run2 = { on: false, paused: false, panel: false, minutes: 20, pos: 0, last: 0, raf: 0, lock: null, switched: false, ahead: 0 };
  var isHafs2 = () => (document.documentElement.dataset.riwaya || "hafs") === "hafs";
  var bar = () => document.getElementById("autoReadBar");
  function render4() {
    const b = bar();
    if (!b) return;
    b.hidden = !run2.on;
    b.dataset.state = run2.paused ? "paused" : "running";
    b.classList.toggle("panel", run2.paused && run2.panel);
    b.querySelector('[data-ar="settings"]').setAttribute("aria-expanded", String(run2.paused && run2.panel));
    b.querySelector(".ar-speed b").textContent = ar2(run2.minutes);
    b.querySelector('[data-ar="less"]').disabled = run2.minutes <= MINUTES[0];
    b.querySelector('[data-ar="more"]').disabled = run2.minutes >= MINUTES[MINUTES.length - 1];
    b.querySelector('[data-ar="toggle"]').setAttribute("aria-label", run2.paused ? "متابعة القراءة التلقائية" : "إيقاف القراءة التلقائية");
    document.documentElement.classList.toggle("auto-reading", run2.on);
  }
  function setShift(px) {
    track.style.setProperty("--ar-shift", px ? `${-px}px` : "0px");
  }
  function renderAhead() {
    const p = reading.currentPage;
    if (p === run2.ahead) return;
    run2.ahead = p;
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 200));
    for (const n of [p + 1, p + 2]) if (n <= TOTAL_PAGES) idle(() => ensurePage(n).catch(() => {
    }));
  }
  function step2(now) {
    if (!run2.on || run2.paused) return;
    const page = track.querySelector(".page")?.offsetHeight || innerHeight;
    if (Math.abs(track.scrollTop - Math.floor(run2.pos)) > 3) run2.pos = track.scrollTop;
    if (run2.last) run2.pos += (now - run2.last) * page * PAGES_PER_JUZ / (run2.minutes * 6e4);
    run2.last = now;
    const end = track.scrollHeight - track.clientHeight;
    if (run2.pos >= end) {
      track.scrollTop = end;
      stopAutoRead();
      showToast("انتهت القراءة التلقائية عند آخر المصحف");
      return;
    }
    const whole = Math.floor(run2.pos);
    if (Math.abs(track.scrollTop - whole) >= 1) track.scrollTop = whole;
    setShift(run2.pos - track.scrollTop);
    renderAhead();
    run2.raf = requestAnimationFrame(step2);
  }
  async function keepAwake(on) {
    try {
      if (on && !run2.lock && navigator.wakeLock && document.visibilityState === "visible") {
        run2.lock = await navigator.wakeLock.request("screen");
        run2.lock.addEventListener?.("release", () => {
          run2.lock = null;
        });
      } else if (!on && run2.lock) {
        await run2.lock.release();
        run2.lock = null;
      }
    } catch {
      run2.lock = null;
    }
  }
  function setPaused(p) {
    if (!run2.on || run2.paused === p) return;
    run2.paused = p;
    if (!p) run2.panel = false;
    cancelAnimationFrame(run2.raf);
    setShift(0);
    run2.pos = track.scrollTop;
    run2.last = 0;
    if (!p) run2.raf = requestAnimationFrame(step2);
    keepAwake(!p);
    render4();
  }
  function startAutoRead() {
    if (!isHafs2()) {
      showToast("القراءة التلقائية لرواية حفص فقط");
      return false;
    }
    if (!packReady("base")) {
      showToast("القراءة التلقائية تعمل في المصحف المنزّل", { action: "تنزيل", run: openDownloads });
      return false;
    }
    run2.switched = !isScrollView();
    if (run2.switched) setScrollView(true, { remember: false });
    const saved = Number(storageGet(MINUTES_KEY, "20"));
    run2.minutes = MINUTES.includes(saved) ? saved : 20;
    run2.on = true;
    run2.paused = true;
    run2.ahead = 0;
    hideTools();
    render4();
    setPaused(false);
    return true;
  }
  function stopAutoRead() {
    if (!run2.on) return;
    run2.on = false;
    cancelAnimationFrame(run2.raf);
    setShift(0);
    keepAwake(false);
    render4();
    if (run2.switched && isScrollView()) setScrollView(false, { remember: false });
    run2.switched = false;
  }
  function changeMinutes(d) {
    const i = MINUTES.indexOf(run2.minutes) + d;
    run2.minutes = MINUTES[Math.max(0, Math.min(MINUTES.length - 1, i))];
    storageSet(MINUTES_KEY, String(run2.minutes));
    render4();
  }
  function initAutoRead() {
    bar()?.addEventListener("click", (e) => {
      const a = e.target.closest("[data-ar]")?.dataset.ar;
      if (a === "more") changeMinutes(1);
      else if (a === "less") changeMinutes(-1);
      else if (a === "settings") {
        run2.panel = !run2.panel;
        render4();
      } else if (a === "toggle") setPaused(!run2.paused);
      else if (a === "close") stopAutoRead();
    });
    document.getElementById("autoReadBtn")?.addEventListener("click", startAutoRead);
    track.addEventListener("pointerdown", () => {
      if (run2.on && !run2.paused) setPaused(true);
    }, { passive: true });
    new MutationObserver(() => {
      if (run2.on && (!isScrollView() || !isHafs2())) {
        run2.switched = false;
        stopAutoRead();
      }
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-view", "data-riwaya"] });
    document.addEventListener("visibilitychange", () => {
      if (run2.on && !run2.paused) keepAwake(true);
    });
    render4();
  }

  // src/reader/memorize.mjs
  var KEY7 = "zad:memorize";
  var LIMITS = { group: [1, 10], each: [1, 10], silence: [0, 4] };
  var session = null;
  var isHafs3 = () => (document.documentElement.dataset.riwaya || "hafs") === "hafs";
  var perAyahReciters = () => RECITERS.filter((r) => !isSurahOnly(r));
  var times = (n) => n === 1 ? "مرة" : n === 2 ? "مرتان" : `${ar(n)} مرات`;
  var label2 = { group: (n) => times(n), each: (n) => n === 1 ? "بدون" : times(n), silence: (n) => n === 0 ? "بدون" : times(n) };
  function suggestedRange() {
    const root = document.querySelector(`.page[data-page="${reading.currentPage}"]`);
    const keys = [...new Set([...root?.querySelectorAll("[data-ayah]") || []].map((e) => e.dataset.ayah))];
    const first = reading.selectedKey || keys[0] || "1:1";
    const v = verseParts(first);
    const same2 = keys.map(verseParts).filter((k) => k.s === v.s && k.a >= v.a);
    return { s: v.s, from: v.a, to: same2.length ? Math.max(...same2.map((k) => k.a)) : v.a };
  }
  async function afterAyah() {
    if (!active()) return true;
    if (!session.silence) return true;
    const seg = playback.activeSegment;
    const seconds = seg ? seg.end - seg.start : Number.isFinite(audio.duration) ? audio.duration : 0;
    if (!(seconds > 0)) return true;
    const id = playback.playbackRequestId;
    audio.pause();
    await new Promise((r) => setTimeout(r, seconds * 1e3 * session.silence / (playback.play.speed || 1)));
    return id === playback.playbackRequestId && playback.playbackWanted !== false;
  }
  function active() {
    if (!session) return false;
    const p = playback.play;
    if (p.surah === session.s && p.from === session.from && p.to === session.to) return true;
    endSession();
    return false;
  }
  function endSession() {
    session = null;
    playbackHooks.afterAyah = null;
    playbackHooks.rangeEnd = null;
  }
  async function rangeEnd() {
    if (!active()) return;
    const { s, from, to, test } = session;
    endSession();
    if (!test) {
      showToast("انتهت جلسة التحفيظ");
      return;
    }
    const keys = [];
    for (let a = from; a <= to; a++) keys.push(`${s}:${a}`);
    const p = await getVersePage(keys[0]).catch(() => null);
    if (p) await go(p);
    startRecite(keys);
    showToast("انتهت الجلسة، فسمّع: المس الآية لتكشفها");
  }
  function helpSheet() {
    sheet("أنواع التكرار", `<div class="mz-help">
    <section><h4>تكرار نطاق الآيات</h4><p>تُتلى آيات النطاق من أولها إلى آخرها، ثم يُعاد النطاق كله بعدد المرات التي تختارها.</p></section>
    <section><h4>تكرار الآية الواحدة</h4><p>تُعاد كل آية قبل الانتقال إلى التي بعدها، حتى تثبت في الذهن.</p></section>
    <section><h4>السكتة بقدر الآية</h4><p>بعد كل آية يتوقف القارئ مدةً بطولها (أو ضعفيها…) لتردّدها بنفسك قبل الآية التالية.</p></section>
    <section><h4>اختبار بعد الجلسة</h4><p>حين تنتهي الجلسة تُخفى آياتها في المصحف، والمس أي آية لتكشفها أو تخفيها.</p></section>
  </div>`);
  }
  function openMemorize() {
    if (!isHafs3()) {
      showToast("جلسة التحفيظ لرواية حفص الآن");
      return;
    }
    const list = perAyahReciters();
    const saved = storageJsonGet(KEY7, {}) || {};
    const r0 = list.find((r) => r.id === saved.reciter) || list.find((r) => r.id === playback.reciter?.id) || list[0];
    const range = suggestedRange();
    const val = { group: saved.group || 3, each: saved.each || 1, silence: saved.silence ?? 1, test: saved.test !== false };
    const stepper = (k) => `<div class="mz-row"><span>${{ group: "تكرار نطاق الآيات", each: "تكرار الآية الواحدة", silence: "السكتة بقدر الآية" }[k]}</span>
    <div class="mz-step" data-k="${k}"><button type="button" data-d="1" aria-label="زيادة">+</button><b></b><button type="button" data-d="-1" aria-label="إنقاص">−</button></div></div>`;
    const b = sheet("جلسة التحفيظ", `<div class="settings mz">
    <div class="field"><label>القارئ</label><button type="button" class="mz-qari" id="mzQari"><span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></div>
    <div class="field"><label>السورة</label><select id="mzSurah">${playerSurahOptions(range.s)}</select></div>
    <div class="grid2"><div class="field"><label>من الآية</label><select id="mzFrom"></select></div><div class="field"><label>إلى الآية</label><select id="mzTo"></select></div></div>
    <div class="mz-head"><h4>التكرار</h4><button type="button" class="mz-help-btn" aria-label="شرح أنواع التكرار">؟</button></div>
    ${stepper("group")}${stepper("each")}${stepper("silence")}
    <div class="mz-row mz-test"><span>اختبار بعد الجلسة<small>تُخفى آيات الجلسة حين تنتهي لتسمّعها</small></span><button type="button" class="iconbtn rm-sw" id="mzTest" aria-label="اختبار بعد الجلسة" aria-pressed="false"></button></div>
    <button type="button" class="apply" id="mzStart">ابدأ جلسة التحفيظ</button>
  </div>`);
    b.classList.add("player-backdrop");
    const $ = (s) => b.querySelector(s);
    let reciter = r0;
    const showQari = () => {
      $("#mzQari span").textContent = reciter.name;
    };
    showQari();
    $("#mzQari").onclick = () => openReciterSheet({
      current: reciter.id,
      blocked: (r) => isSurahOnly(r) ? "لا يصلح للتحفيظ: السورة كاملة دون توقيت للآيات" : null,
      onPick: (id) => {
        reciter = list.find((r) => r.id === id) || reciter;
        showQari();
      }
    });
    const fill = (s, from, to) => {
      $("#mzFrom").innerHTML = audioAyahOptions(s, from);
      $("#mzTo").innerHTML = opts(maxAyah(s), Math.min(to, maxAyah(s)));
    };
    fill(range.s, range.from, range.to);
    $("#mzSurah").onchange = () => {
      const s = Number($("#mzSurah").value) || 1;
      fill(s, 1, maxAyah(s));
    };
    const paint = () => b.querySelectorAll(".mz-step").forEach((el3) => {
      const k = el3.dataset.k, [lo, hi] = LIMITS[k];
      el3.querySelector("b").textContent = label2[k](val[k]);
      el3.querySelector('[data-d="-1"]').disabled = val[k] <= lo;
      el3.querySelector('[data-d="1"]').disabled = val[k] >= hi;
    });
    b.querySelectorAll(".mz-step button").forEach((btn) => btn.onclick = () => {
      const k = btn.closest(".mz-step").dataset.k, [lo, hi] = LIMITS[k];
      val[k] = Math.max(lo, Math.min(hi, val[k] + Number(btn.dataset.d)));
      paint();
    });
    paint();
    const test = $("#mzTest");
    test.setAttribute("aria-pressed", String(val.test));
    b.querySelector(".mz-test").onclick = () => {
      val.test = !val.test;
      test.setAttribute("aria-pressed", String(val.test));
    };
    $(".mz-help-btn").onclick = helpSheet;
    $("#mzStart").onclick = async () => {
      const s = Number($("#mzSurah").value) || 1, start = audioStartSelection(s, $("#mzFrom").value), to = Number($("#mzTo").value);
      if (to < start.ayah) {
        showToast("اختر نهاية بعد البداية");
        return;
      }
      storageJsonSet(KEY7, { reciter: reciter.id, group: val.group, each: val.each, silence: val.silence, test: val.test });
      b.remove();
      const p = await getVersePage(`${s}:${start.ayah}`).catch(() => null);
      if (p && p !== reading.currentPage) await go(p);
      session = { s, from: start.ayah, to, silence: val.silence, test: val.test };
      playbackHooks.afterAyah = afterAyah;
      playbackHooks.rangeEnd = rangeEnd;
      await playRange({ reciter, surah: s, start, to, each: val.each, group: val.group });
    };
  }
  function initMemorize() {
    document.getElementById("memorizeBtn")?.addEventListener("click", openMemorize);
  }

  // src/reader/offline.mjs
  var OFFLINE_LIBRARY_KEY = "zad:offline-library-v1";
  function rememberOfflineLibrary(ready2) {
    try {
      if (ready2) localStorage.setItem(OFFLINE_LIBRARY_KEY, "1");
      else localStorage.removeItem(OFFLINE_LIBRARY_KEY);
      localStorage.removeItem("zad:quran-offline-v1");
    } catch (_) {
    }
  }
  async function requestPersistentStorage() {
    try {
      if (navigator.storage?.persist) await navigator.storage.persist();
    } catch (_) {
    }
  }
  function postToWorker(message) {
    navigator.serviceWorker?.ready?.then((reg) => (reg.active || reg.waiting || reg.installing)?.postMessage(message)).catch(() => {
    });
  }
  function initOffline() {
    initOfflinePacks({ sheet, showToast, post: postToWorker });
    if ("serviceWorker" in navigator) {
      let paintOfflineProgress = function(done2, total) {
        const safeTotal = Math.max(1, Number(total) || 1);
        const pct = Math.max(0, Math.min(100, Math.round((Number(done2) || 0) * 100 / safeTotal)));
        lastOfflinePercent = pct;
        if (offlineSetupFill) offlineSetupFill.style.width = `${pct}%`;
        if (offlineSetupPercent) offlineSetupPercent.textContent = `${ar(pct)}٪`;
        if (offlineSetupTrack) offlineSetupTrack.setAttribute("aria-valuenow", String(pct));
        if (offlineSetupTitle) offlineSetupTitle.textContent = "جارٍ إتمام ملفات القرآن الكريم والتفسير اللازمة للعمل دون اتصال";
        offlineSetup?.classList.add("show");
      }, hideOfflineProgress = function(delay = 0) {
        clearTimeout(offlineHideTimer);
        offlineHideTimer = setTimeout(() => offlineSetup?.classList.remove("show"), delay);
      };
      const offlineSetup = document.getElementById("offlineSetup");
      const offlineSetupFill = document.getElementById("offlineSetupFill");
      const offlineSetupPercent = document.getElementById("offlineSetupPercent");
      const offlineSetupTrack = document.getElementById("offlineSetupTrack");
      const offlineSetupTitle = document.getElementById("offlineSetupTitle");
      let offlineHideTimer = null, lastOfflinePercent = 0;
      navigator.serviceWorker.addEventListener("message", (event) => {
        const data = event.data || {};
        if (data.type === "PACKS_STATUS" || data.type === "PACKS_PROGRESS" || data.type === "PACKS_DONE") {
          packsMessage(data);
          if (data.type === "PACKS_PROGRESS") {
            paintOfflineProgress(data.done, data.total);
            if (offlineSetupTitle) offlineSetupTitle.textContent = "جارٍ تنزيل ما اخترته للقراءة دون اتصال";
          } else if (data.type === "PACKS_DONE") {
            if (data.ok) {
              paintOfflineProgress(100, 100);
              if (offlineSetupTitle) offlineSetupTitle.textContent = "اكتمل التنزيل للقراءة دون اتصال";
              hideOfflineProgress(900);
            } else hideOfflineProgress(0);
          } else if (data.type === "PACKS_STATUS") maybeFirstNotice();
          return;
        }
        if (data.type === "OFFLINE_LIBRARY_READY") {
          rememberOfflineLibrary(true);
          requestPersistentStorage();
          if (offlineSetup?.classList.contains("show")) {
            paintOfflineProgress(100, 100);
            if (offlineSetupTitle) offlineSetupTitle.textContent = "اكتمل التجهيز للعمل دون اتصال";
            hideOfflineProgress(900);
          } else {
            hideOfflineProgress(0);
          }
        } else if (data.type === "OFFLINE_LIBRARY_INCOMPLETE") {
          rememberOfflineLibrary(false);
          if (!navigator.onLine || Number(data.failed) > 0) {
            hideOfflineProgress(0);
            if (lastOfflinePercent > 0 || Number(data.failed) > 0) showToast("لم يكتمل التجهيز؛ ستُستكمل الملفات الناقصة عند المحاولة مجدداً");
          }
        } else if (data.type === "OFFLINE_LIBRARY_PROGRESS") {
          if (data.kind === "library" && data.fresh === true && Number(data.done) === 0) zuPackFresh();
          paintOfflineProgress(data.done, data.total);
        } else if (data.type === "AUDIO_OFFLINE_PROGRESS") {
          const job2 = audioDownloadJobs.get(String(data.tag || ""));
          if (job2) {
            const pct = Math.round((Number(data.done) || 0) * 100 / Math.max(1, Number(data.total) || 1));
            setAudioDownloadButton(job2.btn, "downloading", pct);
          }
        } else if (data.type === "AUDIO_OFFLINE_DONE") {
          const tag = String(data.tag || ""), job2 = audioDownloadJobs.get(tag);
          if (!job2) return;
          audioDownloadJobs.delete(tag);
          if (Number(data.failed) === 0) {
            putAudioOfflinePackage(job2.pkg);
            setAudioDownloadButton(job2.btn, "downloaded");
            listenOnDownloaded(job2.pkg);
            showToast("أصبحت السورة متاحة للتشغيل دون اتصال");
          } else {
            refreshAudioDownloadButton(job2.btn, job2.s).catch(() => setAudioDownloadButton(job2.btn, "available"));
            showToast("تعذّر تنزيل السورة كاملة، حاول مرة أخرى");
          }
        }
      });
      const prepareReaderServiceWorker = () => navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).then((reg) => reg.update().catch(() => reg)).then(() => navigator.serviceWorker.ready).then((reg) => {
        const worker = reg.active || reg.waiting || reg.installing;
        if (navigator.onLine) worker?.postMessage({ type: "ENSURE_OFFLINE_SHELL" });
        worker?.postMessage({ type: "PACKS_STATUS", refresh: navigator.onLine });
      }).catch(() => {
      });
      if (document.prerendering) document.addEventListener("prerenderingchange", prepareReaderServiceWorker, { once: true });
      else prepareReaderServiceWorker();
      window.addEventListener("online", () => postToWorker({ type: "PACKS_STATUS", refresh: true }));
      window.addEventListener("offline", () => packsMessage({ type: "PACKS_REFRESH" }));
      navigator.serviceWorker.addEventListener("controllerchange", () => postToWorker({ type: "PACKS_STATUS", refresh: navigator.onLine }));
    }
  }

  // src/reader/bootstrap.mjs
  function readerUsageSurface() {
    return document.querySelector(".zad-listen") ? "listen" : document.querySelector(".quran-index") ? "quran" : "reader";
  }
  function initBootstrap() {
    (async () => {
      try {
        validateStaticData();
        buildPageShells();
        const early = readerEntryParams();
        const passiveDirectEntry = early.direct && (early.listen || early.home);
        let earlyIndexOpened = false;
        {
          const stored = storageJsonGet(STORAGE_KEYS.lastSurface, null);
          const plainHome = !ayahFromHash() && !early.page && !early.juz && !early.surah && (early.home || !early.direct && (early.listen || stored?.surface !== "reader"));
          if (early.listen && (early.direct || plainHome)) {
            await loadQcfMeta();
            validateMetadataConsistency();
            const saved = Number(storageJsonGet(STORAGE_KEYS.lastPosition, null)?.page);
            if (saved >= 1 && saved <= TOTAL_PAGES) reading.currentPage = saved;
            loading.classList.add("hide");
            if (early.surah) playback.listenTarget = { surah: early.surah, reciter: RECITERS.find((r) => r.id === early.qari) || playback.reciter };
            openListenPage();
            earlyIndexOpened = true;
          } else if (plainHome) {
            await loadQcfMeta();
            validateMetadataConsistency();
            const saved = Number(storageJsonGet(STORAGE_KEYS.lastPosition, null)?.page);
            if (saved >= 1 && saved <= TOTAL_PAGES) reading.currentPage = saved;
            const tab = stored?.surface === "quran-home" && ["s", "j", "m"].includes(stored?.tab) ? stored.tab : "s";
            loading.classList.add("hide");
            openQuranIndex(tab, { home: true });
            earlyIndexOpened = true;
          }
        }
        await Promise.all([
          document.fonts.load('48px "QCF4_QBSML"'),
          document.fonts.load('48px "QCF4_Hafs_01"')
        ]);
        try {
          await document.fonts.load('64px "QUL_SurahHeader"', SURAH_HEADER_GLYPHS[1]);
          reading.surahHeaderReady = true;
        } catch (_) {
          reading.surahHeaderReady = false;
        }
        await loadQcfMeta();
        validateMetadataConsistency();
        reading.currentPage = 1;
        let previousVisit = null;
        const m = storageJsonGet(STORAGE_KEYS.lastPosition, null), savedPage = Number(m?.page);
        if (savedPage >= 1 && savedPage <= TOTAL_PAGES) {
          reading.currentPage = savedPage;
          previousVisit = { ...m, page: savedPage };
        }
        if (!passiveDirectEntry) archivePreviousVisit(previousVisit);
        const entry = early;
        if (entry.qari && !entry.direct) {
          playback.reciter = RECITERS.find((r) => r.id === entry.qari) || defaultReciter();
          storageJsonSet(STORAGE_KEYS.qari, playback.reciter);
        }
        let deepLinkedAyah = entry.direct ? null : ayahFromHash();
        if (entry.direct === "read" && entry.surah) {
          const max = Number(reading.chapterMap.get(entry.surah)?.verses_count || 0);
          deepLinkedAyah = `${entry.surah}:${entry.ayah && entry.ayah <= max ? entry.ayah : 1}`;
        } else if (!entry.direct && !deepLinkedAyah && entry.surah && entry.ayah) {
          const max = Number(reading.chapterMap.get(entry.surah)?.verses_count || 0);
          if (entry.ayah <= max) deepLinkedAyah = `${entry.surah}:${entry.ayah}`;
        }
        const noDeepTarget = !deepLinkedAyah && !entry.page && !entry.juz && !entry.surah;
        const storedSurface = storageJsonGet(STORAGE_KEYS.lastSurface, null);
        const wantsHome = entry.home || entry.listen || !entry.direct && noDeepTarget && storedSurface?.surface !== "reader";
        if (!noDeepTarget && !entry.home) {
          reading.readerReturnToQuranHome = false;
          storageSet(STORAGE_KEYS.readerParent, "");
        } else if (noDeepTarget && storedSurface?.surface === "reader" && storageGet(STORAGE_KEYS.readerParent, "") === "quran-home") reading.readerReturnToQuranHome = true;
        if (deepLinkedAyah) {
          let p = await getVersePage(deepLinkedAyah);
          if (!p && entry.direct === "read") {
            if (deepLinkedAyah.endsWith(":1")) p = Number(reading.chapterMap.get(entry.surah)?.pages?.[0]);
            if (!p) throw Error("Reading target unavailable");
          }
          if (p) reading.currentPage = p;
        } else if (entry.page) {
          reading.currentPage = entry.page;
        } else if (entry.juz) {
          reading.currentPage = juzStartPage(entry.juz);
        }
        await ensurePage(reading.currentPage);
        updatePage(false, false);
        if (!passiveDirectEntry) saveLastPosition();
        if (!wantsHome) saveReaderSurface("reader");
        if (!reading.readerGoPending) loading.classList.add("hide");
        if (deepLinkedAyah) {
          const anchor = ayahElements(deepLinkedAyah, document.querySelector(`.page[data-page="${reading.currentPage}"]`) || document)[0];
          if (anchor) selectVerse(deepLinkedAyah, anchor, true);
        }
        if (!entry.direct && entry.autoplay && entry.surah) prepareSurahFromDeepLink(entry.surah);
        prefetchAround(reading.currentPage).then(() => trimPageDom(reading.currentPage));
        loadTafsirIndex().catch((err) => console.warn("tafsir index unavailable", err));
        pruneRetiredAudioPackages().catch((err) => console.warn("retired audio cleanup failed", err));
        reading.readerBootDone();
        if (wantsHome && !earlyIndexOpened) {
          const restoredTab = storedSurface?.surface === "quran-home" && ["s", "j", "m"].includes(storedSurface?.tab) ? storedSurface.tab : "s";
          requestAnimationFrame(() => entry.listen ? openListenPage() : openQuranIndex(restoredTab, { home: true }));
        }
      } catch (e) {
        console.error(e);
        reading.readerBootDone();
        document.querySelector(".quran-index")?.remove();
        loading.classList.remove("hide");
        loading.innerHTML = `<div class="loading-error"><div>${navigator.onLine ? "تعذّر تحميل بيانات المصحف. تحقق من الاتصال ثم أعد المحاولة." : "المصحف غير منزّل على هذا الجهاز، ولا يوجد اتصال الآن. اتصل بالإنترنت ليعمل مباشرة، ونزّله من «التنزيل للقراءة دون اتصال» في خيارات الفهرس ليعمل دون اتصال متى شئت."}</div><button class="loading-retry" type="button">إعادة المحاولة</button></div>`;
        loading.querySelector(".loading-retry")?.addEventListener("click", () => location.reload());
      }
    })();
    new MutationObserver(() => zuSurface(readerUsageSurface())).observe(document.body, { childList: true });
    zuOnSurface((name) => {
      if (name !== "reader") return;
      const r = riwaya();
      zuFeature("riwaya." + r);
      if (r === "hafs" && document.documentElement.dataset.tajweed === "on") zuFeature("tajweed");
    });
    document.addEventListener("zad:riwaya", (e) => {
      if (zuCurrentSurface() === "reader") zuFeature("riwaya." + e.detail);
    });
    zuSurface(readerUsageSurface());
    zuTrackAudio(
      audio,
      () => !!tayassur && playback.continuousStopRef === tayassur.stop && !isSurahOnly(),
      () => playback.reciter?.riwaya ? "riwaya_listen." + playback.reciter.riwaya : null
    );
  }

  // src/shared/account-session.mjs
  var SB_URL = "https://webqpbcijjbawatykoxe.supabase.co";
  var API_KEY = "sb_publishable_51JPJ2XgwWW5l66bwqHN3Q_CJrEtyZv";
  var ACCOUNT_KEY = "zad:account";
  function accountSession() {
    try {
      const s = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || "null");
      if (!(s && typeof s.refresh_token === "string" && typeof s.access_token === "string" && s.user_id)) return null;
      if (typeof s.name !== "string") s.name = [s.first, s.family].filter(Boolean).join(" ");
      return s;
    } catch (_) {
      return null;
    }
  }
  function accountSave(tokens, me) {
    const s = { ...accountSession() || {} };
    if (tokens) {
      s.access_token = tokens.access_token;
      s.refresh_token = tokens.refresh_token;
      s.expires_at = Number(tokens.expires_at) || Math.floor(Date.now() / 1e3) + Number(tokens.expires_in || 3600);
      if (tokens.user && tokens.user.id) s.user_id = tokens.user.id;
      try {
        localStorage.setItem("zad:legacy-account", "1");
      } catch (_) {
      }
    }
    if (me) {
      for (const k of ["first", "family", "birth", "gender", "nationality", "phone"]) delete s[k];
      Object.assign(s, { name: me.name || "", providers: me.providers || [], complete: me.complete === true });
    }
    try {
      localStorage.setItem(ACCOUNT_KEY, JSON.stringify(s));
    } catch (_) {
    }
    return s;
  }
  var GONE_EVENT = "zad:account-gone";
  function accountClear() {
    try {
      localStorage.removeItem(ACCOUNT_KEY);
    } catch (_) {
    }
    try {
      window.dispatchEvent(new StorageEvent("storage", { key: ACCOUNT_KEY, storageArea: localStorage }));
    } catch (_) {
    }
  }
  var authFetch = (path, body, token) => fetch(SB_URL + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: API_KEY, ...token ? { Authorization: "Bearer " + token } : {} },
    body: body == null ? void 0 : JSON.stringify(body)
  });
  var refreshing = null;
  function refresh2(s) {
    if (!refreshing) refreshing = (async () => {
      const r = await authFetch("/auth/v1/token?grant_type=refresh_token", { refresh_token: s.refresh_token });
      if (r.status === 400 || r.status === 401 || r.status === 403) {
        accountClear();
        return null;
      }
      if (!r.ok) throw new Error("refresh " + r.status);
      return accountSave(await r.json(), null).access_token;
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }
  async function accountToken(force = false) {
    const s = accountSession();
    if (!s) return null;
    if (!force && s.expires_at * 1e3 - Date.now() > 6e4) return s.access_token;
    return refresh2(s);
  }
  async function accountRpc(fn, body = {}, { keepalive = false } = {}) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await accountToken(attempt > 0);
      if (!token) throw new Error("signed-out");
      const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
        method: "POST",
        keepalive,
        headers: { "Content-Type": "application/json", apikey: API_KEY, Authorization: "Bearer " + token },
        body: JSON.stringify(body)
      });
      if (r.status === 401 && attempt === 0) continue;
      if (!r.ok) throw new Error(fn + " " + r.status);
      return r.json();
    }
    throw new Error("signed-out");
  }

  // src/shared/account-sync.mjs
  var STATE_KEY = "zad:account-sync";
  var EVERY_MS = 3e4;
  var TOMBSTONE_MS = 120 * 24 * 3600 * 1e3;
  var raw = (k) => {
    try {
      return localStorage.getItem(k);
    } catch (_) {
      return null;
    }
  };
  var json = (k, fallback) => {
    try {
      const v = JSON.parse(raw(k));
      return v ?? fallback;
    } catch (_) {
      return fallback;
    }
  };
  function put(k, value) {
    const before = raw(k);
    const after = value == null ? null : typeof value === "string" ? value : JSON.stringify(value);
    if (before === after) return false;
    try {
      after == null ? localStorage.removeItem(k) : localStorage.setItem(k, after);
    } catch (_) {
      return false;
    }
    try {
      window.dispatchEvent(new StorageEvent("storage", { key: k, oldValue: before, newValue: after, storageArea: localStorage }));
    } catch (_) {
    }
    return true;
  }
  var isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
  var rawGroup = (key, keys) => ({
    key,
    local() {
      const m = {};
      for (const k of keys) {
        const v = raw(k);
        if (v !== null) m[k] = v;
      }
      return m;
    },
    apply(m) {
      for (const k of keys) put(k, typeof m[k] === "string" ? m[k] : null);
    }
  });
  var PAGE_KINDS = ["read", "hifz", "review"];
  var GROUPS = [
    {
      key: "reading.position",
      local() {
        const p = json("zad:qcf4:last-position", null);
        return p && Number(p.page) > 0 ? { p } : {};
      },
      time: (v) => Number(v.savedAt) || 0,
      apply(m) {
        if (isObj(m.p)) put("zad:qcf4:last-position", m.p);
      }
    },
    {
      key: "reading.juz-progress",
      local() {
        const out = {}, all = json("zad:juz-progress-v1", {});
        if (isObj(all)) {
          for (const [code, byJuz] of Object.entries(all))
            if (isObj(byJuz)) {
              for (const [n, page] of Object.entries(byJuz)) if (Number(page) > 0) out[code + ":" + n] = Number(page);
            }
        }
        return out;
      },
      pick: (a, b) => Math.max(Number(a) || 0, Number(b) || 0) || null,
      apply(m) {
        const all = {};
        for (const [id, page] of Object.entries(m)) {
          const i = id.lastIndexOf(":");
          (all[id.slice(0, i)] || (all[id.slice(0, i)] = {}))[id.slice(i + 1)] = page;
        }
        put("zad:juz-progress-v1", Object.keys(all).length ? all : null);
      }
    },
    /* آخر الزيارات: بند لكل صفحة بوقت زيارتها، ولا حذف فيها: ما يخرج من الخمس على جهاز لأن
       زيارة أحدث دفعته لا يُحذف من غيره. يُبقى في الحساب أحدث عشر، ويُعرض أحدث خمس. */
    {
      key: "reading.recent",
      local() {
        const out = {}, list = json("zad:qcf4:recent-visits", []);
        if (Array.isArray(list)) for (const v of list) {
          const p = Number(v && v.page);
          if (p > 0 && (!out[p] || (v.savedAt || 0) > out[p].savedAt)) out[p] = { savedAt: Number(v.savedAt) || 0 };
        }
        return out;
      },
      time: (v) => Number(v.savedAt) || 0,
      noDeletes: true,
      keep: 10,
      apply(m) {
        const list = Object.entries(m).map(([page, v]) => ({ page: Number(page), savedAt: v.savedAt })).sort((a, b) => b.savedAt - a.savedAt).slice(0, 5);
        const now = json("zad:qcf4:recent-visits", []);
        if (JSON.stringify(Array.isArray(now) ? now.map((v) => [Number(v.page), Number(v.savedAt) || 0]) : []) !== JSON.stringify(list.map((v) => [v.page, v.savedAt])))
          put("zad:qcf4:recent-visits", list.length ? list : null);
      }
    },
    {
      key: "bookmarks.pages",
      local() {
        const out = {}, list = json("zad:qcf4:page-bookmarks", []);
        if (Array.isArray(list)) for (const b of list) {
          const kind = PAGE_KINDS.includes(b && b.kind) ? b.kind : "read";
          if (Number(b && b.page) > 0 && (!out[kind] || (b.savedAt || 0) > (out[kind].savedAt || 0))) out[kind] = { page: Number(b.page), savedAt: Number(b.savedAt) || 0 };
        }
        const st = json("zad:stop-mark", null);
        if (isObj(st) && Number(st.page) > 0 && typeof st.ayah === "string") out.stop = { page: Number(st.page), ayah: st.ayah, savedAt: Number(st.savedAt) || 0 };
        return out;
      },
      time: (v) => Number(v.savedAt) || 0,
      apply(m) {
        const list = PAGE_KINDS.filter((k) => isObj(m[k])).map((k) => ({ page: m[k].page, savedAt: m[k].savedAt, kind: k }));
        const { stop: nowStop, ...now } = this.local();
        if (JSON.stringify(now) !== JSON.stringify(Object.fromEntries(list.map((b) => [b.kind, { page: b.page, savedAt: b.savedAt }]))))
          put("zad:qcf4:page-bookmarks", list.length ? list : null);
        const st = isObj(m.stop) ? { page: m.stop.page, ayah: m.stop.ayah, savedAt: m.stop.savedAt } : null;
        if (JSON.stringify(nowStop || null) !== JSON.stringify(st)) put("zad:stop-mark", st);
      }
    },
    {
      key: "hafiz.words",
      local() {
        const m = json("zad:hafiz-words", {});
        return isObj(m) ? m : {};
      },
      time: (v) => Number(v.t) || 0,
      apply(m) {
        put("zad:hafiz-words", Object.keys(m).length ? m : null);
      }
    },
    {
      key: "listen.favorites",
      local() {
        const out = {}, list = json("zad:listen:favorites-v1", []);
        if (Array.isArray(list)) {
          for (const n of list) if (n >= 1 && n <= 114) out[n] = 1;
        }
        return out;
      },
      /* ترتيب المفضّلة يختاره المستخدم بالسحب (listen.mjs) ويُحفظ في القائمة نفسها: يبقى ترتيب الجهاز،
         وما وصل من جهاز آخر يُضاف في آخرها، وما حُذف يُزال. الترتيب نفسه لا يُزامَن. */
      apply(m) {
        const keep = new Set(Object.keys(m).map(Number).filter((n) => n >= 1 && n <= 114));
        const now = json("zad:listen:favorites-v1", []);
        const head = (Array.isArray(now) ? now.map(Number) : []).filter((n, i, a) => keep.has(n) && a.indexOf(n) === i);
        const list = [...head, ...[...keep].filter((n) => !head.includes(n)).sort((a, b) => a - b)];
        put("zad:listen:favorites-v1", list.length ? list : null);
      }
    },
    {
      key: "listen.last",
      local() {
        const l = json("zad:listen:last-v1", null);
        return isObj(l) && l.s ? { l } : {};
      },
      time: (v) => Number(v.at) || 0,
      apply(m) {
        if (isObj(m.l)) put("zad:listen:last-v1", m.l);
      }
    },
    rawGroup("prefs.reader", [
      "zad:qcf4:theme",
      "zad:qcf4:qari",
      "zad:qcf4:continuous",
      "zad:mushaf-tajweed",
      "zad:riwaya",
      "zad:qiraat-shade",
      "zad:tafsir-book",
      "zad:listen:tayassur-v1"
    ]),
    rawGroup("prefs.prayer", ["zad:prayer", "zad:hijri-adjust"])
  ];
  var same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  function localChanges(group, local, base, first, now) {
    const changes = {};
    for (const id of /* @__PURE__ */ new Set([...Object.keys(local), ...Object.keys(base)])) {
      const lv = id in local ? local[id] : null, bv = base[id] ? base[id].v : null;
      if (same(lv, bv) || lv == null && group.noDeletes) continue;
      const t = lv != null && group.time ? group.time(lv) || now : first ? 0 : now;
      changes[id] = { v: lv, t };
    }
    return changes;
  }
  function mergeMaps(group, remote, changes, now) {
    const merged = { ...remote };
    for (const [id, c] of Object.entries(changes)) {
      const r = merged[id];
      if (!r) merged[id] = c;
      else if (group.pick) merged[id] = { v: group.pick(r.v, c.v), t: Math.max(r.t || 0, c.t || 0) };
      else if ((c.t || 0) > (r.t || 0)) merged[id] = c;
    }
    for (const [id, e] of Object.entries(merged)) if (!isObj(e) || e.v == null && now - (e.t || 0) > TOMBSTONE_MS) delete merged[id];
    if (group.keep) Object.entries(merged).sort((a, b) => (b[1].t || 0) - (a[1].t || 0)).slice(group.keep).forEach(([id]) => delete merged[id]);
    return merged;
  }
  var values = (map) => {
    const out = {};
    for (const [id, e] of Object.entries(map)) if (e.v != null) out[id] = e.v;
    return out;
  };
  function stateFor(session2) {
    const s = json(STATE_KEY, null);
    const owner = session2.user_id;
    return s && s.owner === owner && isObj(s.groups) ? s : { owner, since: null, groups: {} };
  }
  var saveState = (s) => {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(s));
    } catch (_) {
    }
  };
  var call = (fn, body, keepalive = false) => accountRpc(fn, body, { keepalive });
  var running = null;
  var lastRun = 0;
  function accountSyncNow(opts2 = {}) {
    if (running) return running;
    running = syncOnce(opts2).catch(() => false).finally(() => {
      running = null;
      lastRun = Date.now();
    });
    return running;
  }
  async function syncOnce({ keepalive = false } = {}) {
    const session2 = accountSession();
    if (!session2 || document.prerendering) return false;
    const state2 = stateFor(session2), now = Date.now();
    const pulled = await call("account_pull", { p_since: state2.since }, keepalive);
    if (!pulled) return false;
    if (pulled.gone) {
      accountClear();
      try {
        window.dispatchEvent(new Event(GONE_EVENT));
      } catch (_) {
      }
      return false;
    }
    const remoteOf = {};
    for (const it of pulled.items || []) if (isObj(it.value)) remoteOf[it.key] = { map: it.value, at: it.updated_at };
    const plan = [];
    for (const g2 of GROUPS) {
      const base = state2.groups[g2.key] || null;
      const remote = remoteOf[g2.key] || base || { map: {}, at: null };
      const changes = localChanges(g2, g2.local(), base ? base.map : {}, !base, now);
      const merged = mergeMaps(g2, remote.map, changes, now);
      g2.apply(values(merged));
      state2.groups[g2.key] = { map: merged, at: remote.at };
      if (!same(merged, remote.map)) plan.push({ g: g2, changes, remote });
    }
    state2.since = pulled.now;
    saveState(state2);
    await pushPlan(session2, state2, plan, now, keepalive);
    return true;
  }
  async function pushPlan(session2, state2, plan, now, keepalive) {
    for (let round = 0; plan.length && round < 3; round++) {
      const items = plan.map(({ g: g2, remote }) => ({ key: g2.key, value: state2.groups[g2.key].map, base: remote.at }));
      let res = await call("account_push", { p_items: items }, keepalive);
      if (res && res.ok === false) {
        res = { ok: true, items: [] };
        for (const item of items) {
          const one = await call("account_push", { p_items: [item] }, keepalive).catch(() => null);
          if (one && one.ok) res.items.push(...one.items);
        }
      }
      if (!res || !res.ok) return;
      const again = [];
      for (const it of res.items || []) {
        const step3 = plan.find((p) => p.g.key === it.key);
        if (!step3) continue;
        if (!it.conflict) {
          state2.groups[it.key].at = it.updated_at;
          continue;
        }
        const remote = { map: isObj(it.value) ? it.value : {}, at: it.updated_at };
        const merged = mergeMaps(step3.g, remote.map, step3.changes, now);
        step3.g.apply(values(merged));
        state2.groups[it.key] = { map: merged, at: remote.at };
        if (!same(merged, remote.map)) again.push({ ...step3, remote });
      }
      saveState(state2);
      plan = again;
    }
  }
  function initAccountSync() {
    const start = () => {
      setTimeout(() => accountSyncNow(), 1200);
      setInterval(() => {
        if (document.visibilityState === "visible" && Date.now() - lastRun > EVERY_MS - 1e3) accountSyncNow();
      }, EVERY_MS);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") accountSyncNow({ keepalive: true });
        else if (Date.now() - lastRun > 5e3) accountSyncNow();
      });
      window.addEventListener("online", () => accountSyncNow());
      window.addEventListener("storage", (e) => {
        if (e.key === "zad:account" && e.newValue) accountSyncNow();
      });
    };
    if (document.prerendering) document.addEventListener("prerenderingchange", start, { once: true });
    else start();
  }

  // src/reader/app.js
  initState();
  initMushaf();
  initQcfPalettes();
  initGharib();
  initReaderMenu();
  initRecite();
  initAutoRead();
  initMemorize();
  initGuide();
  initReadingTools();
  initLibrary();
  initPlayerUi();
  initAudioPlayback();
  initTransportControls();
  initRiwayaPlayer();
  initPlaylistUi();
  initListen();
  initTayassar();
  initAppearance();
  initOffline();
  initBootstrap();
  initAccountSync();
})();
