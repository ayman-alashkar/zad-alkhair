import { chromium } from "playwright";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const ctx = await b.newContext({ viewport:{width:742,height:1040}, serviceWorkers:"block" });
await ctx.addInitScript(()=>{localStorage.setItem("zad:guide-v3","1")});
const p = await ctx.newPage();
await p.goto("http://localhost:8765/quran-read/?page=107");
await p.locator('.page[data-page="107"] .word').first().waitFor();
await p.waitForTimeout(600);
const probe = await p.evaluate(() => {
  for (const w of document.querySelectorAll('.page[data-page="107"] .word:not(.gharib):not(.end)')) {
    const r = w.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height * 0.85;
    const under = document.elementFromPoint(x, y)?.closest(".word");
    if (under && under !== w && under.dataset.ayah !== w.dataset.ayah) return { x, y, ayah: w.dataset.ayah, under: under.dataset.ayah };
  }
});
console.log(probe);
await p.mouse.click(probe.x, probe.y);
await p.waitForTimeout(500);
console.log(await p.evaluate(() => [...new Set([...document.querySelectorAll('.page[data-page="107"] [data-ayah].selected')].map(x => x.dataset.ayah))]));
await b.close();
