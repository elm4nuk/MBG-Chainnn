# Menyalakan demo testnet di Vercel

Proyek Vercel: **mbg-chainnn** → https://mbg-chainnn.vercel.app/

Semua pengaturan build ada di [`vercel.json`](../vercel.json), jadi tercatat di git. Ada tiga hal yang **harus diklik sekali** di dashboard Vercel, karena tidak bisa diatur dari repo: Root Directory, Environment Variables, dan Redeploy.

## Cara kerjanya

```mermaid
sequenceDiagram
  autonumber
  actor K as Kurir (HP penguji)
  participant W as Vercel: aplikasi React
  participant R as Vercel Function /api/rpc<br/>(relayer demo, region sin1)
  participant S as RPC Sepolia
  participant C as Kontrak MBGChain

  K->>W: tekan "Ambil batch"
  W->>R: eth_call (simulasi aturan kontrak)
  R->>S: diteruskan (metode baca diizinkan)
  S-->>W: lolos
  W->>R: eth_sendTransaction {from: akun kurir, to: kontrak, data: ambilBatch(8), nonce}
  Note over R: cek: from = akun demo? to = kontrak? value = 0?<br/>fungsi ada di ABI? saldo cukup? rate limit?
  R->>R: tanda tangani pakai kunci dari AKUN_DEMO_KEYS<br/>(kunci tidak pernah keluar dari server)
  R->>S: eth_sendRawTransaction
  S->>C: transaksi masuk blok (±12 detik)
  R-->>W: tx hash
  W-->>K: "Dikirim ke jaringan Sepolia…" + link Etherscan
  W->>R: getTransactionReceipt (tiap 2,5 detik)
  R-->>W: tercatat di blok N
  W-->>K: Bukti transaksi ✔
```

**Kenapa kunci privatnya aman?** Browser hanya mengirim *permintaan* ("akun kurir mau memanggil `ambilBatch`"), bukan kunci. Kunci 7 akun petugas hanya ada di Environment Variables Vercel, dibaca oleh function di server, dan tidak pernah dikirim balik, ditulis ke log, atau ikut ke bundle browser (sudah dicek otomatis). Relayer juga hanya mau menandatangani transaksi ke kontrak MBGChain, tanpa ETH, dan untuk fungsi yang memang ada di kontrak. Jadi seandainya URL-nya disalahgunakan, saldo demo tidak bisa dikuras untuk hal lain.

## Langkah 1 · Root Directory

Vercel → proyek **mbg-chainnn** → **Settings** → **Build & Deployment**

| Pengaturan | Isi |
|---|---|
| Root Directory | **kosongkan** (root repo, tempat `vercel.json` dan folder `api/`) |
| Framework Preset | **Other** |
| Build Command / Output Directory / Install Command | biarkan **tidak di-override** (diambil dari `vercel.json`: `npm run testnet:build`, `frontend/dist`, `npm ci`) |
| Node.js Version | **22.x** (atau 24.x) |

Klik **Save**.

## Langkah 2 · Environment Variables

Vercel → **Settings** → **Environment Variables**. Centang **Production** dan **Preview**, lalu aktifkan **Sensitive** untuk variabel rahasia.

| Nama | Jenis | Wajib? | Isi |
|---|---|---|---|
| `AKUN_DEMO_KEYS` | 🔒 rahasia, server | **wajib** | Nilai baris `AKUN_DEMO_KEYS` di `.env`, yaitu teks setelah tanda `=` (JSON berisi 7 kunci petugas) |
| `SEPOLIA_RPC_URL` | 🔒 rahasia, server | opsional | URL RPC Alchemy/Infura kalau punya, mis. `https://eth-sepolia.g.alchemy.com/v2/KEY` (awalan `eth-sepolia`, bukan `linea-sepolia`). Kosong = RPC publik `ethereum-sepolia-rpc.publicnode.com`. Alchemy gratis membatasi `eth_getLogs` 10 blok; relayer otomatis membaca event dari RPC berikutnya |
| `SEPOLIA_RPC_CADANGAN` | server | opsional | RPC cadangan kalau yang utama gagal (bawaan: publicnode). Terakhir selalu dicoba `rpc.sepolia.ethpandaops.io` lalu `sepolia.drpc.org`, yang masih menyimpan log lama |
| `SUPABASE_URL` | server | **wajib untuk foto bukti** | Project URL Supabase, mis. `https://abcdefgh.supabase.co` (Settings → API). Lihat Langkah 2b |
| `SUPABASE_SECRET_KEY` | 🔒 rahasia, server | **wajib untuk foto bukti** | Secret key Supabase (`sb_secret_…`, atau `service_role` lama `eyJ…`). JANGAN pakai publishable/anon key, dan jangan pernah taruh di frontend |
| `SUPABASE_BUCKET` | server | opsional | Nama bucket foto (bawaan `bukti-foto`) |
| `MBG_KONTRAK` | server | opsional | Alamat kontrak. Kosong = dari `frontend/public/kontrak-sepolia.json` |
| `DEMO_KODE` | server | **jangan diisi dulu** | Kode akses kelas. Halaman aplikasi belum punya kolom untuk mengisinya, jadi kalau di-set, aplikasi tidak bisa memanggil relayer |
| `RATE_TX_PER_MENIT` | server | opsional | Batas transaksi per IP per menit (bawaan 40). Satu kelas di Wi-Fi kampus biasanya berbagi 1 IP |
| `RATE_BACA_PER_MENIT` | server | opsional | Batas baca per IP per menit (bawaan 1200) |
| `SALDO_MIN` | server | opsional | Saldo minimum akun (ETH, bawaan `0.00002`). Di bawah ini transaksi ditolak dengan pesan "Saldo demo habis" |
| `GAS_MAKS` | server | opsional | Batas gas per transaksi (bawaan 3.000.000) |

**Jangan** masukkan `DEPLOYER_KEY` atau `ETHERSCAN_API_KEY` ke Vercel. Relayer sengaja tidak memegang kunci admin (halaman Admin hanya bisa melihat data di demo).

Tidak ada variabel `VITE_…`. Mode testnet dipilih oleh build command (`--mode testnet`), dan tidak ada rahasia yang perlu sampai ke browser.

### Cara menyalin `AKUN_DEMO_KEYS` tanpa menampilkannya di layar (Mac)

```bash
cd ~/"Downloads/MBG-Chainnn miaww/mbg-chain-migrasi"
grep '^AKUN_DEMO_KEYS[=]' .env | cut -d= -f2- | sed "s/^'//; s/'\$//" | tr -d '\n' | pbcopy
pbpaste | node -e 'JSON.parse(require("fs").readFileSync(0,"utf8")); console.log("✔ JSON valid, siap ditempel")'
```

Baris kedua menyalin nilainya ke clipboard tanpa mencetaknya, sekaligus membuang tanda kutip `'…'` pembungkus dari `.env` (Vercel menyimpan nilai apa adanya, jadi kutip itu membuat relayer menolak dengan pesan "AKUN_DEMO_KEYS bukan JSON yang valid"). Baris ketiga memastikan isinya JSON yang benar tanpa menampilkannya. Tempel (⌘V) ke kolom *Value* di Vercel, lalu salin sesuatu yang lain supaya clipboard bersih. Jangan screenshot halaman ini setelah nilainya terisi.

## Langkah 2b · Supabase untuk foto bukti lapangan

Foto bukti (ompreng selesai masak, foto penolakan, foto penerimaan/insiden) disimpan di **database Supabase**, bukan di
blockchain. Kontrak hanya mencatat **SHA-256 foto** (hash), jadi foto yang diganti diam-diam di database langsung terdeteksi
"tidak cocok" di aplikasi.

```mermaid
sequenceDiagram
  participant HP as HP petugas
  participant API as Vercel /api/bukti
  participant DB as Supabase (Postgres + Storage)
  participant R as Relayer /rpc
  participant C as Kontrak MBGChain (Sepolia)
  HP->>HP: kompres foto (±300 KB), buang EXIF/GPS
  HP->>API: unggah foto
  API->>API: hitung SHA-256 sendiri
  API->>DB: simpan berkas + baris bukti_foto
  API-->>HP: hash 0x…
  HP->>R: catatSelesaiMasak(id, hash)
  R->>C: transaksi (event berisi hash)
  Note over HP,C: Saat dilihat: foto diunduh dari DB, di-hash ulang di browser,<br/>dibandingkan dengan hash di event kontrak
```

1. Buat akun di [supabase.com](https://supabase.com) → **New project**. Region: **Southeast Asia (Singapore)** (dekat dengan Vercel `sin1`). Simpan password database di password manager (tidak dipakai aplikasi).
2. **SQL Editor → New query**, tempel isi [`docs/supabase-bukti.sql`](supabase-bukti.sql), klik **Run**. Ini membuat tabel `bukti_foto` (RLS aktif, tanpa akses publik) dan bucket privat `bukti-foto`.
3. **Project Settings → API Keys**: salin **Project URL** dan **Secret key** (`sb_secret_…`; kalau project lama, `service_role`).
4. Isi `SUPABASE_URL` dan `SUPABASE_SECRET_KEY` di Vercel (Production) **dan** di `.env` lokal (dipakai `npm run testnet:seed` untuk mengunggah foto contoh).

## Langkah 3 · Deploy

Vercel men-deploy produksi dari branch **`main`**. Setelah branch `demo-testnet` digabung ke `main` dan di-push, Vercel otomatis build. Kalau env variable baru diisi setelah build terakhir, buka **Deployments → ⋯ → Redeploy**.

> Deploy *Preview* (branch selain `main`) di paket Hobby dilindungi login Vercel, jadi teman sekelas tidak bisa membukanya. Untuk dicoba orang lain, pakai URL produksi.

## Langkah 4 · Cek otomatis

```bash
npm run testnet:cek -- https://mbg-chainnn.vercel.app            # hanya membaca, gratis
npm run testnet:cek -- https://mbg-chainnn.vercel.app --tulis    # + 1 transaksi uji (±15 detik)
```

Semua baris harus ✔. Arti baris yang paling sering merah:

| Merah | Artinya | Perbaiki |
|---|---|---|
| `kontrak-sepolia.json → HTTP 404` | Vercel masih membangun dari folder `frontend` atau dari commit lama | Langkah 1 (Root Directory kosong), lalu Redeploy |
| `Relayer /rpc → HTTP 404` | Folder `api/` tidak ikut ter-deploy | Langkah 1 |
| Build Logs: `location /vercel/build/frontend` + `Missing script: "testnet:build"` | Root Directory masih `frontend`. Kotak Root Directory punya tombol **Save sendiri**, jadi mudah terlewat | Kosongkan Root Directory → klik Save di kotak itu → deploy ulang |
| Build hijau tapi tetap 404 | Yang di-Redeploy adalah deployment lama (commit sebelum relayer), biasanya yang berlabel *Current* | Di Deployments, pilih deployment dengan commit terbaru `main`, baru Redeploy |
| `/api/bukti → HTTP 503` dengan pesan `SUPABASE_URL dan SUPABASE_SECRET_KEY wajib diisi` | Env Supabase belum terbaca oleh deployment ini: nama salah ketik, tidak dicentang **Production**, diisi sebagai *Shared Environment Variable* di level Team tanpa di-link ke project, atau env diisi setelah deployment dibuat | Betulkan di Settings → Environment Variables project, lalu Redeploy deployment terbaru (env hanya terbaca oleh deployment yang dibuat sesudahnya) |
| `/api/bukti → HTTP 503` dengan pesan `Cannot find module '../frontend/public/kontrak-sepolia.json'` | Berkas JSON tidak ikut dikemas ke Function | Sudah diperbaiki: `api/bukti.js` memakai `import … with { type: 'json' }` |
| Status GitHub `Skipped - Not affected` | Commit tidak mengubah file apa pun (mis. commit kosong), jadi Vercel melewati deploy | Push commit yang benar-benar mengubah file, atau Redeploy deployment commit terbaru dari dashboard |
| `[RelayerBelumSiap] … AKUN_DEMO_KEYS` | Env variable belum terisi atau belum Redeploy | Langkah 2, lalu Redeploy |
| `[SaldoDemoHabis]` | Saldo akun petugas habis | `npm run testnet:saldo`, lalu `npm run testnet:danai` |

Log relayer (metode, akun, status, durasi, tanpa kunci) bisa dilihat di Vercel → **Logs**.

## Menjalankan versi yang sama di laptop

```bash
npm run testnet:dev        # Vite + relayer lokal (kunci dari .env), buka http://localhost:5173
npm run testnet:preview    # sama, tapi dari hasil build (npm run testnet:build)
```

`/rpc` dilayani middleware Vite yang memanggil `server/relayer.js`, persis kode yang dipakai Vercel Function. Jadi tidak perlu `vercel dev` atau login Vercel.
