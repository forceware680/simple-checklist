# DESIGN.md

Arah desain untuk Laporan Manual Persediaan 2026. Transcribe dari dokumentasi yang sudah ada di repo (`styles.css` header + `AGENTS.md`), bukan buatan baru.

## Design Read

Tool operasional untuk pengurus barang OPD pemerintah — neo-brutalism, dial **ENERGY 3 / RHYTHM 2 / MOTION 1**.

Prinsip: border tebal + hard offset shadow (bukan soft), warna solid flat, sudut kecil, tipografi berat. Warna = hierarki (penerimaan vs pengeluaran).

## Identitas

- Aplikasi internal OPD (pemerintah): pengurus mencatat penerimaan per bulan dan pengeluaran per semester, lalu admin mencocokkan dengan SIMASET.
- Neobrutalism — bukan dark mode, bukan gradient/glow/glass/emoji.
- Tidak punya halaman marketing: satu alat, satu alur.

## Palette (token `styles.css`)

- `--bg #efe7d6` (krem, kanvas hangat) · `--ink #171512` · `--paper #ffffff`
- `--yellow #ffd400` — aksen utama + grup penerimaan
- `--pink #ff5ca8` — grup pengeluaran (pembeda hierarki) · `--pink-deep #a8145e` — teks pink di latar terang
- `--blue #2d6bff` — fokus custom · `--blue-deep #1e4fd6` — header grup stock
- `--green #145f31` — sukses / saldo · `--red #b71c16` — error / negatif
- `--muted #6b665b` — teks sekunder · softs: `--yellow-soft #fff3c4`, `--pink-soft #ffd9ea`
- Batas: 2.5px · radius 10px / 7px · shadow `5px 5px 0 ink` / `3px 3px 0 ink`
- Disiplin palet (R-29): hijau/merah/biru/pink = semantik (sukses/error/fokus/pengeluaran), bukan warna dekoratif. Jangan tambah hue baru tanpa alasan semantik.

## Tipografi

- Display: **Archivo Black** — headings, labels, tombol.
- Body: **Manrope** — teks biasa.
- Angka: `Intl.NumberFormat('id-ID')` — format Indonesian `100.000,00`.

## Layout

- Desktop 1280px (halaman Laporan Manual punya Full Screen toggle).
- ≤1200px: ringkasan 3 kolom · ≤760px: 1 kolom, topbar wrap, form 1 kolom.
- WCAG AA wajib di semua pasangan teks/latar.
- Tombol min 44px tap target.

## Motion

- Subtle: sweep, count-up, stagger langkah, fade dropdown, marquee status rekonsiliasi. Respect `prefers-reduced-motion`.
- Marquee = satu loop purposif (status rekonsiliasi live), di-stop di `prefers-reduced-motion`. Motion hanya mengarahkan perhatian, bukan hiasan.

## Dials

ENERGY 3 / RHYTHM 2 / MOTION 1

- ENERGY 3: neobrutalism = border tebal + shadow hard = "berteriak" tapi tetap fungsional.
- RHYTHM 2: konsisten, dengan beberapa break (beranda vs halaman form vs halaman ringkasan).
- MOTION 1: hover states + reveal yang halus, tidak ada choreography berat.
