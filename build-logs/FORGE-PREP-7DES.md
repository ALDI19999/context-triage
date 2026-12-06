# Codegeist — FORGE PREP 7 DES 2026 (dimajukan atas perintah Boy 02:12 WIB)

Perintah Boy 7 Des 02:12 WIB: tanpa perintah/tanya pun semua proyek wajib
berjalan inisiatif-otomatis, tidak ada parkiran. Prep ini memajukan Codegeist
sampai titik token — satu-satunya sisa langkah sesudah ini adalah pembuatan
token oleh agen induk. Freeze tetap 18 Des; deadline submit **23 Des 2026
03:00 WIB**. Basis: BUILD-START-6DES.md (di folder `codegeist-2026/`).

---

## 1. Perubahan manifest.yml — blok `app.rovo` DITERAPKAN ✅

Mengikuti persis resep terverifikasi BUILD-START-6DES.md §3 (skema resmi
manifest reference, dibaca live 6 Des): blok terkomentar lama
(`tag: context-triage` = 14 char, TIDAK VALID) diganti blok aktif:

```yaml
  rovo:
    tag: ctriage
    description: Cross-functional intake, dependency and escalation triage for Jira teams.
    keywords:
      - triage
      - workload
      - priority
      - teamwork-graph
```

Verifikasi terukur malam ini:

| Field | Nilai | Batas | Status |
|---|---|---|---|
| `tag` | `ctriage` — 7 char | maks 8 | ✅ |
| `description` | 73 char | maks 100 | ✅ |
| `keywords` gabungan | 36 char (6+8+8+14) | maks 50 | ✅ |
| Sintaks YAML | parse OK; modul: jira:issuePanel, rovo:agent, rovo:mcp, action, function | — | ✅ |
| Scope | 9 (3 Jira + 6 graph) | cap 50 | ✅ |

Status git: ` M manifest.yml` — perubahan di working tree, BELUM di-commit
(commit jaring pengaman adalah Langkah 3 di FORGE-NEXT-STEPS.md).

## 2. Validasi lokal — angka persis malam ini (7 Des ±02:1x WIB)

| Uji | Hasil |
|---|---|
| `npm test` (`node --test "test/*.test.js"`) | **34 pass / 0 fail** (tests 34, duration 303,58 ms) — target 34/34 TERCAPAI, re-verifikasi segar (bukan angka warisan 6 Des) |
| `npm run check:claims` | **OK** — "34 automated tests passing, fixture in sync, README weights match src/triage.js" |
| `forge lint` | **TERTAHAN di gerbang login** — `Error: Not logged in. Run forge login, or set the FORGE_EMAIL and FORGE_API_TOKEN environment variables before trying again.` Persis perilaku terdokumentasi DESIGN §2: lint mustahil tanpa login, bahkan untuk manifest manual. BUKAN error manifest. |
| `forge whoami` | Sama: `Error: Not logged in...` — status login bersih, sesuai harapan pre-token |

## 3. Catatan lingkungan — Forge CLI sempat hilang, sudah dipulihkan

- Awal sesi ini `forge` TIDAK ditemukan (`which forge` kosong, `/usr/bin/forge`
  tidak ada, tidak ada `@forge` di global node_modules) — pola yang sama
  seperti instalasi probe 24 Nov yang hilang bersama pergantian VM
  (BUILD-START §1).
- Dipulihkan malam ini juga: `npm install -g @forge/cli@16.0.0` (158 paket)
  → `forge --version` = **16.0.0** di `/usr/bin/forge`, persis versi dan
  lokasi terdokumentasi. Node v24.22.1 · npm 10.9.4 (sesuai syarat Forge).
- `forge settings set usage-analytics false` ✔ (dengan
  `XDG_CONFIG_HOME=/tmp/forge-probe/config`) — consent analytics tidak lagi
  memblokir mode non-TTY.

## 4. Satu-satunya sisa langkah — TOKEN (di tangan agen induk)

Semua yang bisa dikerjakan tanpa token SUDAH selesai: manifest valid, tes
hijau, CLI siap, urutan eksekusi tertulis di
**build-logs/FORGE-NEXT-STEPS.md** (whoami → create → lint → test →
deploy → install → verifikasi panel).

Yang tersisa persis satu, dan memang bukan pekerjaan lokal:

> **Pembuatan API token ber-scope Forge** di id.atlassian.com (Security →
> API tokens → "Create API token with scopes" → app **Forge**) oleh agen
> induk lewat browser sesi login Boy, ditangkap lewat **Secure Vault**
> (nilai tampil satu kali — tidak lewat chat/file/log), lalu diinjeksikan
> sebagai `FORGE_EMAIL` + `FORGE_API_TOKEN` per Langkah 1
> FORGE-NEXT-STEPS.md.

Begitu token mendarat, build hari ke-0 jalan tanpa persiapan tambahan.
Pengingat yang tetap berlaku: trial Rovo TIDAK dinyalakan sebelum ±16 Des
(BUILD-START §4a); consent 9 scope menyatu dengan install pertama.

---

*Dikerjakan 7 Des 2026 atas inisiatif otomatis (perintah Boy 02:12 WIB).
Tidak ada login yang dilakukan, tidak ada token yang dibuat/disentuh, tidak
ada kredensial yang ditampilkan. Modal $0.*
