/* الختمات على كيندل: مشاهدة فقط، برمز الختمة (khatmah_view بالمفتاح العام، كما يراها الزائر).
   تعليم الجزء يبقى في التطبيق على الهاتف، لأنه يحتاج الدخول بالحساب. الرموز تُحفظ على الجهاز. */
import { $, ar, esc, load, save } from "./common.mjs";
import { SUPABASE_URL, SUPABASE_KEY } from "../home/config.mjs";
import { JUZ_PAGES } from "../home/quran-map.mjs";

async function view(code) {
  const r = await fetch(SUPABASE_URL + "/rest/v1/rpc/khatmah_view", {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY },
    body: JSON.stringify({ p_code: code }),
  });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

const codes = () => load("khatmahs", []);

function drawList() {
  const list = codes();
  $("khatmah").innerHTML = `<form id="add" class="form row">
      <label>رمز الختمة<input id="code" maxlength="4" autocomplete="off" autocapitalize="characters" dir="ltr"></label>
      <button type="submit" class="btn">أضف</button></form>
    <p class="msg" id="msg"></p>
    <div class="list">${list.map(c => `<a class="btn wide" href="?code=${encodeURIComponent(c.code)}">${esc(c.title || c.code)}</a>`).join("")}</div>
    <p class="note">هنا تشاهد الختمة فقط. لأخذ جزء أو تعليمه مقروءًا استعمل زاد الخير على هاتفك.</p>`;
  $("add").onsubmit = async e => {
    e.preventDefault();
    const code = $("code").value.trim().toUpperCase();
    if (!code) return;
    $("msg").textContent = "…";
    try {
      const k = await view(code);
      if (!k) { $("msg").textContent = "لا توجد ختمة بهذا الرمز."; return; }
      const next = codes().filter(c => c.code !== k.code).concat([{ code: k.code, title: k.title }]);
      save("khatmahs", next);
      location.href = "?code=" + encodeURIComponent(k.code);
    } catch (err) { $("msg").textContent = "تعذّر الاتصال، حاول بعد قليل."; }
  };
}

async function drawOne(code) {
  const box = $("khatmah");
  box.innerHTML = '<p class="msg">…</p>';
  let k;
  try { k = await view(code); } catch (e) { box.innerHTML = '<p class="msg">تعذّر الاتصال، حاول بعد قليل.</p>'; return; }
  if (!k) { box.innerHTML = '<p class="msg">لا توجد ختمة بهذا الرمز.</p>'; return; }
  save("khatmahs", codes().map(c => (c.code === k.code ? { code: k.code, title: k.title } : c)));
  const names = {};
  k.members.forEach(m => { names[m.id] = m.name; });
  const done = k.juz.filter(j => j.status === "done").length;
  $("title").textContent = k.title || "الختمة";
  box.innerHTML = `${k.dedication ? `<p class="note">${esc(k.dedication)}</p>` : ""}
    <p class="summary">قُرئ ${ar(done)} من ٣٠ جزءًا${k.roundNo > 1 ? " · الدورة " + ar(k.roundNo) : ""}</p>
    <table class="juz-table">${k.juz.map(j => {
      const state = j.status === "done" ? "مقروء" : j.ownerId ? "يقرؤه" : "متاح";
      const who = j.ownerId && names[j.ownerId] ? esc(names[j.ownerId]) : "";
      const start = JUZ_PAGES[j.number - 1][0];
      return `<tr class="${j.status === "done" ? "done" : ""}"><td><a href="/kindle/quran/?page=${start}">الجزء ${ar(j.number)}</a></td><td>${who}</td><td>${state}</td></tr>`;
    }).join("")}</table>
    <p><button type="button" class="link" id="forget">أزل هذه الختمة من كيندل</button></p>`;
  $("forget").onclick = () => {
    save("khatmahs", codes().filter(c => c.code !== k.code));
    location.href = "/kindle/khatmah/";
  };
}

export function initKhatmah() {
  const code = new URLSearchParams(location.search).get("code");
  if (code) drawOne(code.toUpperCase());
  else drawList();
}
