# CLAUDE.md — MBG-Chain (versi DEMO TUGAS KULIAH di Sepolia + Vercel)

> Taruh di root repo `MBG-Chainnn/`. Claude Code membacanya otomatis setiap sesi.
> Ini versi **demo kuliah**, bukan versi pemerintah. Jangan merombak arsitektur besar (NestJS, Besu, dll.) di sini.

## 1. Siapa yang kamu bantu
- **Firaz (Vieruu)**, mahasiswa Business Information Technology BINUS, minor Blockchain. Belajar sambil praktik dan lebih mudah menangkap penjelasan visual.
- Jelaskan dalam **Bahasa Indonesia santai**, pakai analogi game kalau membantu. Tampilkan rencana singkat sebelum coding. Setelah selesai, kasih perintah persis untuk mencoba dan 1–3 poin "yang dipelajari".
- Ikuti konvensi repo: nama variabel, fungsi, dan file dalam **Bahasa Indonesia** (`daftarkanBatch`, `useSesi`).

## 2. Tujuan
Tugas DTSC6018001 Prototyping Blockchain Project (BINUS, Kelompok 1). Targetnya:
1. Kontrak `MBGChain` berjalan di **testnet Sepolia** (chainId 11155111) dan bisa dicek dosen di Etherscan.
2. Aplikasi di **Vercel** bisa dicoba **orang lain dari HP/laptop masing-masing, tanpa MetaMask dan tanpa Sepolia ETH**. Mereka memilih akun demo per peran seperti sekarang, dan **semua penguji melihat data yang sama** (bukan chain pribadi di browser).
3. Mode yang sudah ada **tetap jalan**: `npm run demo:start` (Hardhat lokal), `npm test` (39 test), dan build GitHub Pages (`npm run pages:build`, chain di browser) sebagai cadangan kalau Sepolia lambat saat presentasi.

## 3. Kondisi repo yang relevan (sudah dicek)
- Frontend memanggil blockchain lewat `${origin}/rpc` (`frontend/src/lib/sesi.jsx`), lalu membaca `/kontrak.json` dan `/akun-demo.json` dari `frontend/public/`.
- `client/mbgchain.js` memakai viem `custom` transport + **alamat akun** (bukan kunci privat), jadi transaksi dikirim sebagai `eth_sendTransaction` dan **node yang menandatangani**. Di lokal, `/rpc` adalah proxy Vite ke Hardhat yang akunnya terbuka. Di Vercel, `/rpc` dilayani relayer demo `api/rpc.js` → `server/relayer.js` (lihat `docs/VERCEL-ENV.md`).
- `scripts/deploy.js` sudah mendukung `RPC_URL` + `PRIVATE_KEY` dan memberi nama jaringan `sepolia` untuk chainId 11155111, tapi `frontend/public/kontrak.json` hanya ditulis untuk jaringan lokal.
- `contracts/MBGChain.sol`: `BATAS_KONSUMSI = 4 hours` dan `AMBANG_PERINGATAN = 1 hours` adalah `constant`. Di testnet **waktu tidak bisa dimajukan** (`evm_increaseTime` hanya ada di chain lokal), jadi kondisi "mendekati batas" dan "lewat batas" baru muncul setelah menunggu 3–4 jam sungguhan.
- `client/mbgchain.js` → `_event()` membaca event dengan `fromBlock: 0n`. Di Sepolia ini lambat atau ditolak RPC (banyak RPC membatasi rentang blok `eth_getLogs`).
- Sepolia: satu blok sekitar 12 detik. Setiap aksi butuh ~12–30 detik sampai tercatat.
- Login memakai `SANDI_DEMO = 'mbgchain'` di browser. Untuk demo kuliah ini masih boleh, tapi relayer di server tetap harus dilindungi (lihat §4).

## 4. Arsitektur demo yang dipilih

```mermaid
flowchart LR
  P[Penguji di HP/laptop] --> V[Vercel: frontend React statis]
  V -->|/rpc| F[Vercel Function api/rpc.js<br/>relayer demo]
  F -->|baca: eth_call, eth_getLogs, ...| R[RPC Sepolia<br/>Alchemy/Infura + cadangan publik]
  F -->|tulis: tanda tangani pakai kunci akun demo<br/>dari Environment Variables| R
  R --> S[(Kontrak MBGChain<br/>di Sepolia)]
  D[Dosen] --> E[Sepolia Etherscan<br/>kontrak terverifikasi]
  E --> S
```

Inti idenya: **`api/rpc.js` berpura-pura menjadi "node dengan akun terbuka"**, persis seperti Hardhat lokal. Jadi `client/mbgchain.js` dan halaman React hampir tidak perlu diubah:
- Metode baca diteruskan ke RPC Sepolia (allowlist).
- `eth_accounts` mengembalikan alamat akun demo.
- `eth_sendTransaction` dari akun demo **ditandatangani di server** dengan kunci dari Environment Variables Vercel, lalu dikirim sebagai `eth_sendRawTransaction`.
- Metode lain ditolak.

Aturan keamanan relayer (wajib, karena saldo Sepolia terbatas dan URL-nya publik):
1. `to` wajib sama dengan alamat kontrak MBGChain. `value` wajib 0. Deploy kontrak lewat relayer ditolak.
2. Selector fungsi harus ada di ABI kontrak (allowlist dari ABI).
3. `from` harus akun demo yang terdaftar.
4. Batas gas per transaksi dan rate limit per IP. Saat saldo akun di bawah ambang, kembalikan pesan ramah "Saldo demo habis, hubungi tim".
5. Kunci privat **tidak pernah** dikirim ke browser, tidak di-log, dan tidak di-commit.
6. Opsional: "kode akses kelas" (`DEMO_KODE` di env server) dikirim lewat header setelah login, supaya bot acak tidak bisa menguras saldo.

## 5. Mode jaringan
| Mode | Perintah | Chain | Penanda tangan |
|---|---|---|---|
| Lokal | `npm run demo:start` | Hardhat 1337 | Node Hardhat (akun terbuka) |
| Pages (cadangan) | `npm run pages:build` | Ganache di browser, terpisah per pengunjung | Ganache browser |
| **Testnet (baru)** | Vercel / `npm run testnet:dev` | Sepolia 11155111 | `api/rpc.js` (relayer demo) |

## 6. Aturan main
1. Satu branch: `demo-testnet`. Commit kecil dengan pesan jelas (`feat(relayer): ...`).
2. `npm test` harus tetap hijau. Kalau konstruktor kontrak berubah, perbarui test, deploy, `chainBrowser.js`, dan seed di commit yang sama.
3. **Jangan commit** `.env`, kunci privat, atau file kunci akun testnet. Tambahkan polanya ke `.gitignore` dan pasang pengecekan (mis. gitleaks atau skrip sederhana) sebelum commit.
4. Kunci privat akun demo Sepolia **bukan** mnemonic Hardhat publik. Generate yang baru, simpan di `.env` lokal dan Environment Variables Vercel.
5. Kalau butuh akun, API key, atau klik di dashboard (Alchemy, faucet, Vercel), **berhenti dan beri tahu Firaz langkah persisnya**. Jangan mengarang nilai.
6. Sebelum memasang paket, cek versi terbaru (`npm view <paket> version`) dan kunci versi persis seperti konvensi repo.
7. Jujur di UI: mode testnet menampilkan banner bahwa batas waktu dipercepat untuk demo (aturan asli BGN 4 jam).
