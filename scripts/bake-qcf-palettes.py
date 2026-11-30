"""يكتب مجموعات ألوان المصحف (scripts/qcf-palettes.json) في جدول CPAL لخطوط QCF V4.

لماذا: تغيير ألوان خط ملوّن بـoverride-colors في @font-palette-values يُسقط Chromium على Windows
(STATUS_BREAKPOINT) حين يتخلص المتصفح من الخط. فتُكتب المجموعات الست في الخط نفسه، وتختار الصفحة
المجموعة برقمها (base-palette) فقط. لا يتغيّر في الخط إلا جدول CPAL.

التشغيل: python3 scripts/bake-qcf-palettes.py  (يحتاج fonttools وbrotli)
النتيجة لا تعتمد على ما في CPAL قبله، فإعادة التشغيل لا تغيّر شيئًا.
"""
import json, re, sys
from multiprocessing import Pool
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables.C_P_A_L_ import Color

ROOT = Path(__file__).resolve().parent.parent
SPEC = json.loads((ROOT / "scripts/qcf-palettes.json").read_text(encoding="utf-8"))

def rgba(value):
    if value == "transparent":
        return (0, 0, 0, 0)
    m = re.fullmatch(r"#([0-9A-Fa-f]{6})", value)
    if m:
        h = m.group(1)
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)
    m = re.fullmatch(r"rgba\((\d+),(\d+),(\d+),([\d.]+)\)", value.replace(" ", ""))
    if m:
        r, g, b, a = m.groups()
        return (int(r), int(g), int(b), round(float(a) * 255))
    raise ValueError(value)

def palette(theme, mode):
    c, t = SPEC["ink"][theme], SPEC["tajweed"][theme]
    if mode == "j":
        colors = [c["ink"], t["silent"], t["silent"], t["lazim"], t["jaiz"], t["madd2"], t["ghunna"],
                  t["tafkhim"], t["qalqala"], t["wajib"], c["ayah"], "transparent", "transparent", c["ayah"],
                  "transparent", t["silent"]]
    else:
        ink = c["red"] if mode == "a" else c["ink"]
        colors = [ink] * 10 + [c["ayah"], "transparent", "transparent", c["ayah"], "transparent", ink]
    return [Color(blue=b, green=g, red=r, alpha=a) for r, g, b, a in map(rgba, colors)]

PALETTES = [palette(key[0], key[1]) for key in SPEC["order"]]

def bake(path):
    font = TTFont(path, recalcTimestamp=False)  # يبقى تاريخ الخط كما نشره المجمع
    cpal = font["CPAL"]
    if cpal.numPaletteEntries != 16:
        raise SystemExit(f"{path.name}: expected 16 palette entries, got {cpal.numPaletteEntries}")
    cpal.version = 0
    cpal.palettes = [list(p) for p in PALETTES]
    for attr in ("paletteTypes", "paletteLabels", "paletteEntryLabels"):
        if hasattr(cpal, attr):
            delattr(cpal, attr)
    font.save(path)

fonts = sorted((ROOT / "fonts/qcf-v4").glob("p*.woff*"), key=lambda p: int(re.search(r"\d+", p.name).group()))
if len(fonts) != 604:
    sys.exit(f"expected 604 page fonts, found {len(fonts)}")
if __name__ == "__main__":
    with Pool() as pool:
        pool.map(bake, fonts, chunksize=8)
    print(f"baked {len(PALETTES)} palettes into {len(fonts)} fonts")
