# Notice

- **What:** the KFGQPC V4 (1441H) page fonts, the colour page fonts (COLR/CPAL, with the tajweed colours and the ayah rosettes): one font per page, pages 1–604, named
  `fonts/p<page>.woff2` (`p328.woff` in the colour set, the one page QUL publishes without a woff2).
- **Source:** QUL's font CDN, `https://static-cdn.tarteel.ai/qul/fonts/quran_fonts/v4-tajweed`, as of the
  snapshot date in `manifest.json` (and in the version: `1.<YYYYMMDD>.<patch>`).
- **One change, the colour palettes only (2026-11-30):** Zad Alkhair replaced each font's `CPAL`
  table with its own six palettes (recitation, lafz al-jalala and tajweed, by day and by night), written by
  `scripts/bake-qcf-palettes.py` from `scripts/qcf-palettes.json`. The glyphs, outlines, the `COLR` layers
  and every other table are as QUL published them; `head` keeps its date, and only its checksum follows
  the new `CPAL`. Why: changing a colour font's colours from CSS (`override-colors`) crashes Chromium on
  Windows (STATUS_BREAKPOINT), so the reader now picks a palette by number (`base-palette`) only.
  Before this change every file was byte for byte what the CDN served on the snapshot date.
- **Attribution:** fonts © King Fahd Glorious Qur'an Printing Complex; tajweed colour features by
  Ayman, Rania, Syeds, Naveed, Zahid, Tooba and Anza (Sadaqa-e-Jaria); published by the Quranic
  Universal Library (QUL, <https://qul.tarteel.ai>).
