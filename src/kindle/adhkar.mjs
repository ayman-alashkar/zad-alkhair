/* أذكار كيندل: نصوص «حصن المسلم» نفسها التي في التطبيق (adhkar-data.mjs).
   النقر على الذكر ينقص عدده، حتى يكتمل. العدّ يبدأ من جديد كل يوم. */
import { $, ar, esc, load, save } from "./common.mjs";
import { ZA_LISTS, ZA_TEXT } from "../home/adhkar-data.mjs";
import { todayISO } from "../home/format.mjs";
import { ptGet, ptCurrent, PT_NAMES } from "../home/prayer.mjs";

const SECTIONS = [["morning", "أذكار الصباح"], ["evening", "أذكار المساء"], ["prayer", "أذكار بعد الصلاة"], ["sleep", "أذكار النوم"], ["waking", "أذكار الاستيقاظ"]];

function currentPrayer() {
  const cfg = ptGet();
  try { return cfg ? ptCurrent(cfg) : null; } catch (e) { return null; }
}
/* كما في src/home/adhkar.mjs: للفجر والمغرب زيادات بعد الصلاة. */
function items(section, prayer) {
  const fm = prayer === "fajr" || prayer === "maghrib";
  return ZA_LISTS[section].filter(x => !x[2] || !x[2].only || (x[2].only === "f" ? prayer === "fajr" : fm))
    .map(x => ({ text: ZA_TEXT[x[0]], count: x[2] && x[2].fm && fm ? x[2].fm : x[1], note: (x[2] && x[2].note) || "" }));
}

function drawIndex() {
  $("adhkar").innerHTML = '<div class="list">' + SECTIONS.map(s =>
    `<a class="btn wide" href="?s=${s[0]}">${s[1]}</a>`).join("") + "</div>" +
    '<p class="source">من كتاب «حصن المسلم» للشيخ سعيد بن علي بن وهف القحطاني.</p>';
}

function drawSection(section) {
  const prayer = section === "prayer" ? currentPrayer() : null;
  const list = items(section, prayer);
  const key = section + ":" + todayISO() + (prayer ? ":" + prayer : "");
  const saved = load("adhkar", {});
  let left = saved.key === key && saved.left && saved.left.length === list.length ? saved.left : list.map(i => i.count);
  const title = section === "prayer" && prayer && prayer !== "sunrise" ? "أذكار بعد صلاة " + PT_NAMES[prayer] : SECTIONS.find(s => s[0] === section)[1];
  $("title").textContent = title;
  const box = $("adhkar");
  const draw = () => {
    box.innerHTML = list.map((it, i) => `<button type="button" class="dhikr${left[i] ? "" : " done"}" data-i="${i}">
      ${it.note ? `<span class="note">${esc(it.note)}</span>` : ""}
      <span class="text">${esc(it.text).replace(/\n/g, "<br>")}</span>
      <span class="count">${left[i] ? (it.count > 1 ? "بقي " + ar(left[i]) + " من " + ar(it.count) : "مرة واحدة") : "تمّ"}</span>
    </button>`).join("") + '<p class="source">من كتاب «حصن المسلم» للشيخ سعيد بن علي بن وهف القحطاني.</p>';
  };
  box.onclick = e => {
    const b = e.target.closest(".dhikr");
    if (!b) return;
    const i = Number(b.dataset.i);
    if (!left[i]) return;
    left[i]--;
    save("adhkar", { key, left });
    const count = b.querySelector(".count");
    if (left[i]) count.textContent = "بقي " + ar(left[i]) + " من " + ar(list[i].count);
    else { count.textContent = "تمّ"; b.classList.add("done"); }
  };
  draw();
}

export function initAdhkar() {
  const s = new URLSearchParams(location.search).get("s");
  if (s && ZA_LISTS[s]) drawSection(s);
  else drawIndex();
}
