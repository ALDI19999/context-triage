# FORGE LOGIN PATH — RISET JALUR BERSIH (7 Des 2026, ±02:16 WIB)

Perintah: cari jalur login Forge CLI yang bersih untuk Codegeist — tanpa token
lewat chat, tanpa tangan Boy (inisiatif otomatis Boy 7 Des 02:15 WIB).
Tugas ini RISET saja: tidak ada token dibuat, tidak ada login dijalankan,
tidak ada kredensial ditampilkan.

## Vonis ringkas

1. **Login web/OAuth untuk Forge CLI: TIDAK ADA.** Forge CLI 16.0.0 hanya
   menerima **Atlassian API scoped token**. Tidak ada mode browser login,
   device-code, atau OAuth di `forge login` — terbukti dari dokumentasi resmi
   DAN dari `--help` CLI yang terpasang di VM ini.
2. **Pembuatan + penyimpanan token tanpa nilai terlihat parent: BISA.**
   Browser (sesi login Atlassian Boy) membuat token di id.atlassian.com lalu
   menempelnya langsung ke halaman penangkapan Secure Vault — nilai bergerak
   browser→vault saja, tidak lewat chat/file/log, parent hanya menerima
   sinyal berhasil/gagal.
3. **Vault → CLI lokal: TIDAK ADA jalur yang disahkan.** Tidak ada tool yang
   membaca kembali nilai dari Secure Vault (tool kredensial hanya
   mengembalikan metadata), dan mengekstrak nilai mentah dari penyimpanan
   vault/connector dilarang. Mekanisme connector menyuntikkan kredensial
   hanya ke request HTTP yang dibuat helper Muse sendiri (sistem
   surrogate) — skill custom-connector-setup menegaskan kunci TIDAK BOLEH
   masuk environment variable/helper/log. Binary pihak ketiga seperti
   `forge`, yang menuntut token mentah di env/stdin prosesnya sendiri, tidak
   bisa diberi makan oleh mekanisme itu.
   → **Koreksi atas FORGE-NEXT-STEPS.md Langkah 1:** asumsi "token dari
   Secure Vault diinjeksikan sebagai environment variable" TIDAK bisa
   dieksekusi dengan perangkat yang disahkan saat ini. Langkah 1 perlu
   ditulis ulang mengikuti keputusan parent atas laporan ini.
4. **Browser → CLI langsung: tidak ada saluran.** Browser tidak bisa mengetik
   ke terminal VM; menyimpan token ke file unduhan/workspace dilarang oleh
   aturan kita sendiri (nilai token tidak pernah ditulis ke file/log).

## Bukti

### A. CLI lokal (VM ini, 7 Des 02:16 WIB)

`forge --version` → `16.0.0`. `forge login --help` persis:

```
Usage: forge login [options]
  --verbose                 enable verbose mode
  -u, --email <user email>  specify the email to use
  --read-token              read the API token from stdin
  --non-interactive         run the command without input prompts
  -h, --help                display help for command
```

Tidak ada flag OAuth/browser/web-login satu pun.

### B. Dokumentasi resmi Atlassian

1. **Getting started with Forge** —
   https://developer.atlassian.com/platform/forge/getting-started/
   > "To get started using Forge, you'll install the CLI, **log in with an
   > Atlassian API scoped token**, and prepare an Atlassian site…"
   >
   > Bagian "Log in with an Atlassian API scoped token": buat token di
   > https://id.atlassian.com/manage-profile/security/api-tokens →
   > **Create API token with scopes** → nama + expiry → pilih app **Forge** →
   > Create token → Copy. Lalu `forge login`, masukkan email + token itu.

2. **CLI reference — Command: login** —
   https://developer.atlassian.com/platform/forge/cli-reference/login/
   - Opsi yang didokumentasikan hanya: `--verbose`, `-u/--email`,
     `--read-token`, `--non-interactive`, `-h/--help` (sama persis dengan
     `--help` lokal di atas).
   - Contoh resmi: `cat token.txt | forge login --email FORGE_EMAIL
     --read-token` — "The token isn't passed as an argument, so it doesn't
     appear in your shell history or the process list."
   - "**The `-t, --token` option was removed in Forge CLI 16.** Use
     `--read-token` to pipe the token in, or leave it out to be prompted."
   - "You can optionally provide your credentials by setting environment
     variables instead of using `forge login`." (FORGE_EMAIL +
     FORGE_API_TOKEN — nama variabel terkonfirmasi juga dari pesan error
     CLI di FORGE-PREP-7DES.md §2.)
   - "Both methods require that you specify an Atlassian API scoped token
     as well as an email address that you have registered with Atlassian."
   - Sesudah login, CLI menyimpan kredensial di
     `${XDG_DATA_HOME:-~/.local/share}/Atlassian/Forge/credentials.json`
     (dir 0700, file 0600 di Linux).

Tidak ada satu pun halaman resmi yang menyebut login browser/OAuth/device
flow untuk Forge CLI. Semua sumber resmi yang ditemukan (getting started,
CLI reference, Forge Quest, learning hub Atlassian) seragam: token API saja.

## Tiga saluran masuk token yang sah (dari dok resmi)

| Saluran | Mekanisme | Nilai terlihat oleh |
|---|---|---|
| Prompt interaktif | `forge login` → ketik email + token di prompt | pengetik saja |
| stdin | `forge login --email <email> --read-token` ← pipe | pemilik pipe saja |
| Env var | `FORGE_EMAIL` + `FORGE_API_TOKEN` | pemilik shell saja |

Ketiganya menuntut nilai mentah tiba di proses CLI di VM ini. Inilah tembok
strukturalnya: nilai harus menyeberang dari halaman Atlassian ke proses
lokal, dan setiap penyeberangan yang tersedia saat ini (chat, file, log,
env yang ditulis agen) dilarang oleh aturan kredensial kita.

## Cadangan terakhir (paling sedikit melibatkan Boy) — bila parent memutuskan

Berurutan dari keterlibatan Boy terkecil:

1. **Siapkan separuh bersih sekarang (0 tangan Boy, belum membuka kunci):**
   browser membuat scoped token (app Forge, nama mis. `codegeist-forge-cli`,
   expiry ≤1 tahun) dan menempelnya ke halaman penangkapan Secure Vault.
   Nilai tidak pernah terlihat parent/chat/file/log. Token tersimpan aman —
   tetapi per §3 di atas, belum bisa dipakai CLI sampai ada mekanisme
   injeksi yang disahkan. Ini posisi menunggu terbaik, bukan solusi.
2. **Satu tempel Boy di kartu aman (membuka kunci hanya bila digabung
   mekanisme injeksi resmi):** Boy menempel token satu kali di kartu
   penangkapan Secure Vault (bukan chat). Sendirian, langkah ini mengalami
   tembok yang sama seperti opsi 1 — dicatat jujur supaya tidak dijanjikan
   sebagai solusi.
3. **Satu tempel Boy langsung di prompt CLI (satu-satunya yang terbukti
   bekerja end-to-end hari ini):** sesi `forge login` interaktif di
   perangkat/sesi yang bisa dijangkau tangan Boy, ia menempel token sekali
   di prompt-nya; nilai tidak transit chat/file/log dan tidak terlihat
   agen. Sesudah itu CLI menyimpan kredensialnya sendiri
   (credentials.json 0600) dan semua langkah FORGE-NEXT-STEPS 2–8 berjalan
   otomatis tanpa token disentuh lagi.

Rekomendasi riset ini: tempuh opsi 1 sekarang (nol risiko, nol tangan Boy,
token siap di vault), dan naikkan opsi 3 ke Boy hanya bila parent menilai
mekanisme injeksi vault→CLI memang tidak akan tersedia — kemas sebagai SATU
tempel satu kali, bukan pekerjaan berulang.

## Yang SENGAJA tidak dilakukan riset ini

- Tidak membuat token, tidak menjalankan `forge login`, tidak membuka
  browser (langkah browser adalah wewenang parent).
- Tidak mengubah FORGE-NEXT-STEPS.md — koreksi Langkah 1 ditandai di sini
  untuk diterapkan parent sesudah keputusan jalur.
