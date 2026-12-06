# FORGE — URUTAN EKSEKUSI BEGITU TOKEN TERSEDIA (build hari ke-0)

Siap dijalankan lokal dari VM begitu token API Atlassian ber-scope **Forge**
masuk lewat jalur aman. Tidak ada nilai token di file ini dan tidak boleh ada:
token tampil satu kali saat dibuat, ditangkap lewat **Secure Vault**, lalu
diinjeksikan sebagai environment variable — tidak lewat chat, file, atau log.

Prasyarat yang sudah terpenuhi (per 7 Des 2026, lihat FORGE-PREP-7DES.md):
Node v24.22.1 · npm 10.9.4 · Forge CLI 16.0.0 (`/usr/bin/forge`) ·
manifest.yml sudah memuat blok `app.rovo` yang valid · npm test 34/34 ·
check:claims OK.

---

## Langkah 0 — Siapkan shell (workaround config wajib)

```bash
cd ~/workspace/makefun/codegeist-2026/context-triage
export XDG_CONFIG_HOME=/tmp/forge-probe/config
```

Tanpa `XDG_CONFIG_HOME` di atas, CLI gagal `EPERM chown ~/.config/...`
sebagai root (temuan DESIGN §2). Consent analytics sudah dimatikan
(`forge settings set usage-analytics false`) supaya mode non-TTY tidak
terblokir prompt interaktif.

## Langkah 1 — Injeksi token dari Secure Vault (SATU-SATUNYA titik token masuk)

Token dibuat oleh agen induk via browser: id.atlassian.com → Manage account →
Security → **API tokens → "Create API token with scopes"** → app **Forge** →
salin ke Secure Vault. Dari vault, injeksikan ke sesi shell ini sebagai:

```bash
export FORGE_EMAIL="<email akun Atlassian dari vault/BUILD-START §4>"
export FORGE_API_TOKEN="<nilai token dari Secure Vault — JANGAN ditulis di mana pun>"
```

Alternatif resmi bila env var tidak dipakai: `forge login` interaktif dan
tempel token di prompt-nya (nilai tetap hanya dari vault, tidak diketik
manual dari chat/log). Jangan pernah `echo` kedua variabel ini.

## Langkah 2 — Verifikasi identitas

```bash
forge whoami
```

Harus menjawab akun Atlassian pemilik site (ALDI FERDIANSYAH). Bila masih
`Error: Not logged in`, injeksi Langkah 1 belum benar — berhenti, jangan
lanjut ke create.

## Langkah 3 — Register app → `app.id` tertulis ke manifest

Manifest kita ditulis tangan dan sudah lengkap; `forge create` di sini hanya
untuk ME-REGISTER app dan mengisi `app.id` (baris
`id: ari:cloud:ecosystem::app/<SET BY forge create ON BUILD DAY 0>`).

```bash
git add -A && git commit -m "Pre-create snapshot: manifest app.rovo block" # jaring pengaman
forge create
```

- Bila diminta memilih: template **Jira** / developer space milik akun sendiri.
- Sesudah create: `git diff manifest.yml` — pastikan yang berubah HANYA baris
  `app.id`. Blok `app.rovo` (tag `ctriage`, description, keywords) TIDAK boleh
  berubah/hilang; bila tertimpa template, pulihkan dari commit Langkah 3 lalu
  tulis ulang `app.id` hasil create secara manual.

## Langkah 4 — Lint pertama (gerbang sebelum deploy)

```bash
forge lint
```

Harus bersih (0 error). Perbaikan manifest §3 BUILD-START sudah diterapkan,
jadi lint pertama diharapkan lolos; error apa pun dicatat persis dan diperbaiki
di manifest sebelum deploy — jangan deploy dengan lint kotor.

## Langkah 5 — Re-verifikasi lokal

```bash
npm test               # target 34/34
npm run check:claims   # harus "check:claims OK"
```

## Langkah 6 — Deploy ke development

```bash
forge deploy --environment development
```

## Langkah 7 — Install ke site + consent scope

```bash
forge install --site context-triage.atlassian.net --environment development
```

Install pertama memicu **persetujuan 9 scope** (3 Jira + 6 `read:graph:*`) oleh
admin site — Boy admin org+site sendiri; consent diklik di alur install lewat
browser sesi loginnya (bisa oleh agen induk, tanpa tangan Boy terpisah).
Scope sudah dideklarasikan lengkap sejak install pertama supaya tidak ada
consent ulang di tengah jalan (mitigasi R5).

## Langkah 8 — Verifikasi hidup

- Buka issue di proyek **KAN** di https://context-triage.atlassian.net —
  panel **Context Triage** harus muncul (viewportSize medium).
- Siklus dev panel: `forge tunnel` (Custom UI hanya di Chrome/Firefox).

## Yang SENGAJA tidak dilakukan di urutan ini

- **Trial Standard/Premium untuk Rovo: JANGAN dinyalakan sekarang.** Fase
  panel + Graph jalan di site Free. Trial baru dinyalakan ±16 Des untuk tes
  `rovo:agent`/MCP → freeze 18 Des → submit 21 Des (BUILD-START §4a). Bila
  layar aktivasi trial kelak meminta kartu pembayaran: BERHENTI — perlu
  persetujuan spesifik Boy (aturan modal).
- Submit Devpost + video demo: jadwal 20–21 Des (SUBMISSION.md), bukan
  bagian build hari ke-0.
