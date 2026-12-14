# Prompt Claude Code: MBG-Chain demo di Sepolia + Vercel

Tujuan: aplikasi kamu di Vercel terhubung ke kontrak di **testnet Sepolia**, dan **siapa saja bisa mencoba** dari HP/laptop sendiri tanpa MetaMask dan tanpa membeli apa pun. Semua penguji melihat data yang sama, dan dosen bisa mengecek transaksinya di Etherscan.

Isi paket:
- `CLAUDE.md` (versi demo): taruh di root repo. Kalau kamu sempat menaruh CLAUDE.md versi pemerintah, **ganti** dengan yang ini dulu.
- File ini: persiapan manual + 3 prompt utama + prompt cadangan.

---

## Bagian 0: Yang harus kamu siapkan sendiri (Claude Code tidak bisa melakukannya)

1. **API key RPC Sepolia gratis** di Alchemy atau Infura: buat app, pilih Ethereum Sepolia, salin URL HTTPS-nya. Ini lebih stabil daripada RPC publik saat banyak orang mencoba bersamaan.
2. **Sepolia ETH dari faucet.** Yang paling gampang: Google Cloud Web3 Faucet (login akun Google, tempel alamat wallet). Kirim ke **alamat deployer** yang nanti dibuatkan Claude Code di Prompt A. Kalau kurang, minta anggota kelompok lain ikut klaim ke alamat yang sama, atau coba faucet Alchemy.
3. **Info proyek Vercel:** buka Vercel → Project → Settings → Build & Deployment. Catat: *Root Directory*, *Build Command*, *Output Directory*. Claude Code akan menanyakannya.
4. **Vercel CLI** (opsional tapi memudahkan): `npm i -g vercel`, lalu `vercel login` dan `vercel link` di folder repo.

---

## Cara pakai di VS Code

1. `git checkout -b demo-testnet`
2. Salin `CLAUDE.md` versi demo ke root repo, lalu jalankan `claude` di terminal VS Code.
3. Aktifkan **Plan Mode** (`Shift+Tab` sampai muncul "plan mode"), tempel **Prompt A**, setujui rencananya, biarkan Claude bekerja. Kalau Claude meminta langkah manual (faucet, API key), kerjakan lalu ketik "sudah".
4. `/clear`, lalu lanjut Prompt B, kemudian Prompt C.
5. Merge ke `main` → Vercel otomatis redeploy.

Perkiraan waktu: Prompt A ±1–2 jam, Prompt B ±2–3 jam, Prompt C ±1 jam (termasuk menunggu transaksi Sepolia).

---

## PROMPT A: Kontrak siap testnet, deploy, verifikasi, dan seed

````text
Baca CLAUDE.md dulu. Kita menyiapkan MBG-Chain untuk demo di testnet Sepolia. Tampilkan rencana dulu, tunggu persetujuanku.

1. BATAS WAKTU YANG BISA DIATUR
   - Di contracts/MBGChain.sol, ubah BATAS_KONSUMSI dan AMBANG_PERINGATAN dari `constant` menjadi `immutable` yang diisi lewat constructor(uint64 batasKonsumsi, uint64 ambangPeringatan). Nama getter publiknya JANGAN diganti, supaya kode yang membaca BATAS_KONSUMSI() tetap jalan.
   - Validasi: batasKonsumsi > 0, 0 < ambangPeringatan < batasKonsumsi (custom error baru, tambahkan terjemahannya di PESAN_ERROR client).
   - Default lokal & test = 4 jam / 1 jam (perilaku lama sama persis).
   - Default testnet dibaca dari .env: DEMO_BATAS_MENIT (usul 20) dan DEMO_AMBANG_MENIT (usul 5), supaya saat presentasi kondisi "mendekati batas" dan "lewat batas" bisa muncul dalam hitungan menit.
   - Perbarui semua tempat yang men-deploy kontrak: scripts/deploy.js, frontend/src/lib/chainBrowser.js (mode Pages), helper deploy di test/, dan skrip lain yang relevan.
   - Jalankan `npm test`: 39 test lama harus tetap lulus. Tambah test untuk constructor (nilai valid & tidak valid) dan satu test bahwa batas pendek bekerja.

2. AKUN TESTNET
   - Skrip baru scripts/testnet-akun.js: generate 1 kunci deployer/admin + 1 kunci per petugas demo (sama seperti daftar di deployments/akun-demo.json: SPPG, kurir, PIC sekolah, Puskesmas, dst.). Tulis kuncinya ke .env (DEPLOYER_KEY, AKUN_DEMO_KEYS sebagai JSON atau daftar dipisah koma) — JANGAN pernah ke file yang di-commit. Tulis daftar alamat publiknya (tanpa kunci) ke deployments/akun-demo-sepolia.json.
   - Pastikan .gitignore mencakup .env*, kecuali .env.example. Perbarui .env.example dengan semua variabel baru (nilai kosong + komentar penjelasan Bahasa Indonesia).
   - Setelah itu, BERHENTI dan beri tahu aku alamat deployer yang harus diisi dari faucet, plus perkiraan kebutuhan Sepolia ETH (hitung dari estimateGas deploy + seed + 50 transaksi demo × harga gas Sepolia saat ini, tambah cadangan 2×).

3. DANAI AKUN DEMO
   - Skrip scripts/testnet-danai.js: dari deployer, kirim Sepolia ETH ke setiap akun demo sampai saldonya mencapai target (konfigurasi, mis. 0.01 ETH per akun, atau hasil hitungan langkah 2). Tampilkan tabel saldo sebelum/sesudah. Jangan kirim kalau saldo sudah cukup (idempoten).
   - Skrip scripts/testnet-saldo.js: tabel saldo semua akun + estimasi sisa transaksi.

4. DEPLOY KE SEPOLIA
   - Perbarui scripts/deploy.js supaya untuk jaringan sepolia memakai DEPLOYER_KEY, mengisi constructor dari DEMO_BATAS_MENIT/DEMO_AMBANG_MENIT, lalu menulis:
       deployments/sepolia.json (alamat, ABI, blockNumber deploy, txHash, parameter batas)
       frontend/public/kontrak-sepolia.json (alamat, chainId, blockNumber, abi, batasMenit) — file publik ini AMAN di-commit, tidak berisi rahasia.
   - Script npm: "testnet:akun", "testnet:danai", "testnet:saldo", "testnet:deploy", "testnet:seed", "testnet:verify".

5. VERIFIKASI DI ETHERSCAN
   - Verifikasi source code kontrak di Sepolia supaya dosen bisa membaca kodenya di Etherscan. Pilih cara yang paling sederhana dan masih didukung saat ini (cek dokumentasi terbaru: Etherscan API V2 dengan API key, atau Sourcify tanpa key). Pastikan versi compiler, evmVersion, optimizer, dan argumen constructor sama persis dengan hasil scripts/compile.js.
   - Kalau butuh API key Etherscan, berhenti dan beri tahu aku cara membuatnya.

6. SEED DATA DEMO DI SEPOLIA
   - Buat scripts/testnet-seed.js (atau perluas scripts/seed.js) yang memakai akun admin & akun demo Sepolia: daftarkan organisasi, daftarkan petugas, lalu buat beberapa batch dalam berbagai status (Terdaftar, SelesaiMasak, DalamPerjalanan, Diterima, Disajikan, Ditolak, ada insiden). Pakai skenario dari client/skenario-demo.js kalau cocok.
   - Kirim transaksi berurutan per akun, tampilkan progres (mis. "12/30 tercatat · blok 7.123.456"), dan buat skripnya bisa dilanjutkan kalau terputus (cek data yang sudah ada sebelum mengirim).
   - Tulis frontend/public/akun-demo-sepolia.json: id login, nama tampilan, peran, organisasi, alamat. TANPA kunci.

7. PENUTUP
   - Update README: bagian "Demo testnet Sepolia" berisi alamat kontrak + link Etherscan + cara deploy ulang.
   - Jelaskan ke aku dengan analogi game: kenapa kita butuh banyak akun, apa itu faucet, dan kenapa batas waktu dibuat bisa diatur.
````

---

## PROMPT B: Relayer di Vercel + frontend mode testnet

````text
Baca CLAUDE.md (terutama §3 dan §4), deployments/sepolia.json, dan frontend/src/lib/sesi.jsx. Sekarang kita membuat aplikasi di Vercel memakai kontrak Sepolia. Sebelum mulai, tanyakan ke aku pengaturan proyek Vercel (Root Directory, Build Command, Output Directory) dan cek apakah ada vercel.json. Lalu tampilkan rencana, tunggu persetujuanku.

1. VERCEL FUNCTION api/rpc.js (relayer demo)
   - Taruh di folder api/ pada Root Directory proyek Vercel (sesuaikan dengan jawabanku). Pakai Node.js runtime, gaya export `fetch` Web Standard atau handler yang direkomendasikan dokumentasi Vercel terbaru. Satu file entry point saja, helper boleh di folder terpisah.
   - Menerima JSON-RPC (satu request atau batch array) dari frontend.
   - METODE BACA diteruskan ke SEPOLIA_RPC_URL (env server, berisi API key Alchemy/Infura), dengan fallback ke RPC publik kedua (SEPOLIA_RPC_CADANGAN) kalau yang utama gagal. Allowlist: eth_chainId, net_version, eth_blockNumber, eth_call, eth_estimateGas, eth_gasPrice, eth_maxPriorityFeePerGas, eth_feeHistory, eth_getBalance, eth_getCode, eth_getLogs, eth_getBlockByNumber, eth_getBlockByHash, eth_getTransactionByHash, eth_getTransactionReceipt, eth_getTransactionCount. Tambahkan metode lain hanya kalau client benar-benar memanggilnya (cek dengan log saat uji).
   - eth_accounts → daftar alamat akun demo (dari env).
   - eth_sendTransaction:
       * `from` harus akun demo; `to` harus alamat kontrak dari env MBG_KONTRAK; `value` harus 0 atau kosong; `data` harus diawali selector fungsi yang ada di ABI (bangun allowlist dari ABI saat cold start); deploy (tanpa `to`) ditolak.
       * Isi nonce (pending), gas (estimateGas × 1.2, maksimal GAS_MAKS), dan fee EIP-1559 dari RPC. Tanda tangani dengan viem privateKeyToAccount memakai kunci dari env AKUN_DEMO_KEYS. Kirim lewat eth_sendRawTransaction, kembalikan tx hash.
       * Kalau nonce bentrok (dua orang memakai akun yang sama bersamaan), ambil nonce baru dan coba sekali lagi.
       * Kalau saldo akun di bawah SALDO_MIN, tolak dengan pesan Indonesia yang ramah.
   - Metode lain → error JSON-RPC "metode tidak diizinkan di demo".
   - Rate limit sederhana per IP (in-memory per instance; cukup untuk demo, tulis keterbatasannya di komentar). Opsional: kalau DEMO_KODE di-set, wajib header X-Demo-Kode yang cocok.
   - JANGAN log kunci privat atau body yang berisi kunci. Log ringkas saja: metode, akun (alamat), status, durasi.
   - Pertimbangkan region function yang dekat Indonesia (mis. sin1) kalau tersedia di paket Vercel-ku. Cek dokumentasi dulu.

2. ROUTING
   - vercel.json: rewrite /rpc → /api/rpc (fungsi yang sama dengan path yang dipakai sesi.jsx). Pastikan rute SPA (HashRouter) dan file statis kontrak-sepolia.json, akun-demo-sepolia.json tetap terlayani.
   - Untuk uji lokal, buat `npm run testnet:dev`: jalankan Vite dengan proxy /rpc ke api/rpc.js lokal (pakai `vercel dev`, atau middleware kecil di vite.config.js yang meng-import handler yang sama). Pilih cara yang paling sederhana dan jelaskan alasannya.

3. FRONTEND MODE TESTNET
   - Tambahkan mode build Vite "testnet" (VITE_JARINGAN=sepolia) yang membaca /kontrak-sepolia.json dan /akun-demo-sepolia.json, tanpa mengubah perilaku mode lokal dan mode pages.
   - client/mbgchain.js → _event(): JANGAN lagi membaca dari blok 0. Mulai dari blockNumber deploy (ada di kontrak-*.json), ambil log per potongan rentang blok (mis. 5.000 blok; kalau RPC menolak karena rentang terlalu besar, bagi dua otomatis), dan cache hasil per sesi supaya halaman tidak mengulang query besar. Mode lokal tetap jalan.
   - Waktu tunggu Sepolia ±12–30 detik per aksi: pastikan useTx menampilkan status jelas ("Dikirim ke jaringan Sepolia… biasanya 15–30 detik") plus link "Lihat di Etherscan" begitu tx hash didapat. Polling cukup tiap 2–3 detik (jangan 250 ms ke RPC berbayar).
   - Banner kecil di semua halaman mode testnet: "Demo di testnet Sepolia · batas konsumsi dipercepat jadi {batasMenit} menit (aturan asli BGN 4 jam)". Nilai menit dibaca dari kontrak (BATAS_KONSUMSI()), bukan di-hardcode.
   - Di halaman verifikasi/detail batch, setiap tx hash dan alamat kontrak bisa diklik ke sepolia.etherscan.io.
   - Sembunyikan "Alat demo · majukan jam" di mode testnet (tidak bisa di Sepolia). Pengganti: tombol "Buat batch baru untuk dicoba" di beranda dapur supaya penguji selalu punya batch segar.
   - Kalau relayer membalas saldo habis atau rate limit, tampilkan pesan yang jelas, bukan error mentah.

4. ENVIRONMENT VARIABLES VERCEL
   - Buat docs/VERCEL-ENV.md berisi tabel variabel: nama, server/publik, contoh format, wajib/opsional. Variabel server (SEPOLIA_RPC_URL, AKUN_DEMO_KEYS, MBG_KONTRAK, DEMO_KODE, dll.) TIDAK boleh diawali VITE_. Variabel publik (VITE_JARINGAN, dll.) tidak boleh berisi rahasia.
   - Beri aku perintah `vercel env add ...` per variabel (Production + Preview), atau langkah klik di dashboard kalau aku tidak memakai CLI. Jangan menjalankan perintah yang menulis rahasia ke log terminal yang dibagikan.
   - Set Build Command Vercel ke mode testnet (jelaskan apa yang harus aku ubah di Settings).

5. TES
   - Unit test untuk api/rpc.js: metode dilarang ditolak, `to` selain kontrak ditolak, `value` > 0 ditolak, selector di luar ABI ditolak, `from` bukan akun demo ditolak, transaksi valid ditandatangani (pakai Hardhat lokal sebagai RPC uji supaya tidak menghabiskan Sepolia ETH).
   - Test potongan getLogs dengan RPC palsu yang menolak rentang besar.
   - `npm test` tetap hijau dan `npm run demo:start` tetap jalan.

6. PENUTUP
   - Jelaskan ke aku dengan diagram sequence Mermaid alur "kurir menekan Ambil batch" dari HP sampai tercatat di Sepolia, dan kenapa kunci privatnya aman di server.
````

---

## PROMPT C: Uji bareng, panduan penguji, dan persiapan presentasi

````text
Baca CLAUDE.md. Aplikasi sudah ter-deploy di Vercel dengan mode testnet. Tugasmu sekarang: pastikan aplikasinya benar-benar bisa dicoba orang lain, lalu siapkan bahan presentasi. Tampilkan rencana dulu.

1. UJI E2E TERHADAP SEPOLIA
   - Tambahkan mode di tools/e2e_playwright.py (atau skrip baru tools/e2e_testnet.py) yang menjalankan alur lengkap terhadap URL Vercel (dari argumen/env): dapur buat batch → selesai masak → kurir ambil → PIC terima → sajikan → publik verifikasi. Timeout per langkah disesuaikan dengan Sepolia (±60 detik).
   - Jalankan juga skenario "dua penguji bersamaan" (dua browser context, akun berbeda) untuk memastikan relayer tidak bentrok.
   - Cek responsif (375 px dan 1440 px) dan tidak ada error di console browser.
   - Laporkan hasilnya: lulus/gagal per langkah, waktu rata-rata per transaksi, dan sisa saldo akun (npm run testnet:saldo).

2. PANDUAN PENGUJI
   - docs/CARA-MENCOBA.md (Bahasa Indonesia sederhana, untuk dosen & teman sekelas):
       * Link aplikasi + QR code ke link itu (generate file PNG di docs/qr-demo.png).
       * Tabel akun demo: ID login, peran, apa yang bisa dilakukan. Sandi demo.
       * Misi 5 menit berurutan seperti quest: "Quest 1 — jadi dapur: buat batch…", dst., sampai verifikasi publik dan cek di Etherscan.
       * Catatan: setiap aksi butuh ±15–30 detik karena menunggu blok Sepolia, batas waktu dipercepat jadi {N} menit, data bisa dilihat semua orang (jangan isi data pribadi asli).
       * Kalau error: muat ulang, atau hubungi tim.
   - Tampilkan versi ringkasnya di halaman Masuk mode testnet (tombol "Cara mencoba").

3. OPERASIONAL DEMO
   - `npm run testnet:siapkan-presentasi`: cek saldo semua akun → danai kalau kurang → buat beberapa batch segar dengan waktu masak yang diatur supaya saat presentasi ada batch "Aman", "Mendekati batas", dan "Lewat batas" (hitung mundur dari jam presentasi yang aku masukkan sebagai argumen, mis. --jam 10:00).
   - `npm run testnet:deploy-ulang`: deploy kontrak baru + seed + perbarui file publik, kalau data demo sudah terlalu berantakan. Jelaskan bahwa kontrak lama tetap ada di Sepolia (blockchain tidak bisa dihapus) dan itu justru poin bagus untuk dijelaskan ke dosen.
   - Rencana cadangan: pastikan build GitHub Pages (chain di browser) masih jalan, dan tulis di docs/CARA-MENCOBA.md kapan memakainya (internet kampus lambat / Sepolia macet).

4. BAHAN PRESENTASI
   - docs/SKRIP-PRESENTASI.md: alur demo 7 menit dengan pembagian peran untuk 5 anggota kelompok, apa yang ditunjukkan di layar, kalimat kunci, dan 5 pertanyaan dosen yang mungkin muncul beserta jawabannya (mis. "kenapa pakai blockchain?", "kenapa testnet bukan mainnet?", "siapa yang bayar gas?", "kalau petugas bohong waktu masaknya?", "kenapa ada relayer, bukannya jadi terpusat?"). Jawab jujur, termasuk keterbatasan demo ini.
   - Diagram arsitektur demo (Mermaid) di README, sama dengan CLAUDE.md §4, plus link Etherscan kontrak.

5. CEK AKHIR
   - Pastikan tidak ada rahasia di repo: jalankan gitleaks (atau grep pola 0x + 64 hex di file yang di-track) dan laporkan.
   - Checklist hari-H di docs/SKRIP-PRESENTASI.md: saldo cukup, Vercel deploy terbaru sukses, batch segar sudah dibuat, cadangan Pages siap, QR tercetak.
````

---

## Prompt cadangan

### Kalau ada error

````text
Ada error ini saat [jelaskan: deploy / di Vercel / saat klik tombol X]:
[tempel error lengkap, log Vercel Function kalau ada, dan link tx Etherscan kalau ada]
Reproduksi dulu, cari akar masalahnya, jelaskan penyebabnya dengan bahasa sederhana, perbaiki seminimal mungkin, lalu tambahkan test supaya tidak terulang. Jangan pernah menampilkan isi kunci privat di output.
````

### Cek kesehatan demo sebelum kelas

````text
Jalankan pengecekan cepat demo testnet: (1) npm run testnet:saldo, (2) panggil URL Vercel /rpc dengan eth_chainId dan eth_blockNumber, (3) baca BATAS_KONSUMSI dari kontrak, (4) buat 1 batch uji dari akun dapur lewat relayer lalu cek di Etherscan. Ringkas hasilnya dalam tabel hijau/merah dan apa yang harus aku lakukan kalau ada yang merah.
````

### Bonus: perbaikan UX cepat (kalau masih ada waktu)

````text
Kerjakan perbaikan UX kecil ini tanpa mengubah kontrak:
1. Halaman verifikasi publik: hilangkan pesan yang saling bertentangan (info biru "masih dalam proses" di atas hero merah "lewat batas"). Tampilkan satu kartu vonis besar berbahasa awam ("Aman dimakan sampai 11.42" / "Jangan dimakan, sudah lewat batas" / "Sedang diantar"), lalu detail teknis (tx hash, blok, link Etherscan) di bagian "Untuk auditor" yang bisa dilipat.
2. Dasbor Pantau di desktop: judul halaman rata kiri, tanpa ruang kosong besar di kiri atas.
3. Label QR: tampilkan jam batas konsumsi dengan huruf besar di samping QR.
Perbarui test E2E yang terdampak, cek responsif 375 px dan 1440 px.
````
