# Cara mencoba MBG-Chain (demo testnet Sepolia)

**Link: https://mbg-chainnn.vercel.app/**

<img src="qr-demo-vercel.png" alt="QR code ke https://mbg-chainnn.vercel.app" width="220">

Pindai QR di atas dengan kamera HP untuk langsung membuka demo. Versi untuk dicetak: [`qr-demo-vercel.svg`](qr-demo-vercel.svg).

MBG-Chain mencatat perjalanan makanan Makan Bergizi Gratis dari dapur (SPPG) ke sekolah di blockchain. Setiap tahap tercatat permanen, dan siapa pun bisa memeriksanya di Etherscan.

- Tidak perlu MetaMask, tidak perlu membeli apa pun. Cukup buka link di HP atau laptop.
- Semua penguji memakai **data yang sama**. Batch yang kamu buat bisa dilihat temanmu.
- Setiap pencatatan butuh **±15–30 detik** karena menunggu blok di jaringan Sepolia. Tunggu sampai layar "Bukti transaksi" muncul.
- Aturan asli BGN: makanan wajib dikonsumsi maksimal **4 jam** setelah matang. Di demo ini batasnya **dipercepat jadi 20 menit** supaya status "lewat batas" bisa terlihat.
- Jangan mengisi data pribadi asli (nama, NIK, nomor HP). Data di blockchain publik tidak bisa dihapus.

## Akun demo

Kata sandi semua akun: **`mbgchain`**. Di halaman Masuk, cukup ketuk nama akunnya.

| ID login | Nama | Peran | Bisa apa |
|---|---|---|---|
| `SPPG-CB-007` | Rina | Dapur SPPG Cakung Barat | Daftarkan batch, catat selesai masak, cetak label QR |
| `KUR-MLC-012` | Budi | Kurir | Ambil batch dari dapur |
| `KUR-MLC-015` | Rudi | Kurir | Ambil batch dari dapur |
| `PIC-RI03-021` | Sinta | PIC SDN Rawa Indah 03 | Terima, sajikan, atau tolak batch, lapor insiden |
| `PIC-RI05-004` | Dimas | PIC SDN Rawa Indah 05 | Sama seperti Sinta, untuk SDN 05 |
| `PKM-CKG-002` | dr. Andi | Puskesmas Cakung | Laporkan insiden keamanan pangan |
| `SPPG-PG-003` | Yusuf | Dapur SPPG Pulo Gebang | Sama seperti Rina, untuk dapur lain |
| `ADM-BGN-001` | Admin BGN | Admin | **Hanya melihat** di demo ini |

## Misi 5 menit

Kerjakan berurutan, seperti quest. Pakai satu batch yang sama dari awal sampai akhir.

1. **Quest 1 · Jadi dapur.** Masuk sebagai **Rina**, lalu pilih **Daftarkan batch baru**. Tujuan: *SDN Rawa Indah 03*. Isi menu bebas, lalu **Daftarkan**. Catat kode batchmu (mis. `B-0012`).
2. **Quest 2 · Masak.** Masih sebagai Rina, buka batch tadi, lalu tekan **Catat selesai masak**. Ketuk **Ambil foto** dan potret apa saja (mis. kotak makan atau piring; jangan memotret wajah orang), lalu **Catat sekarang**. Mulai sekarang hitung mundur 20 menit berjalan. Foto disimpan di database, yang dicatat di blockchain hanya sidik jarinya (hash).
3. **Quest 3 · Jadi kurir.** Keluar (menu Profil), masuk sebagai **Budi**, lalu **Ambil batch** pada batch tadi.
4. **Quest 4 · Jadi sekolah.** Keluar, masuk sebagai **Sinta**. Pilih **Pindai QR batch** → **Atau ketik kode batch** → ketik kode batchmu → **Terima batch**, lalu **Sajikan**.
5. **Quest 5 · Jadi orang tua / pengawas.** Keluar. Di halaman Masuk, pilih **Verifikasi batch** dan ketik kode batchmu. Semua tahap tampil beserta waktunya, plus foto dari Quest 2 dengan lencana hijau **Cocok dengan blockchain**.
6. **Quest 6 · Cek sendiri di blockchain.** Ketuk hash transaksi (teks `0x…`) untuk membuka **Sepolia Etherscan**. Di sana terlihat siapa yang mencatat, kapan, dan di blok berapa, tanpa perlu percaya ke aplikasi kami.

**Bonus:** Biarkan batch berstatus *Diterima* lebih dari 20 menit, lalu coba **Sajikan**. Smart contract akan **menolak**, karena batas konsumsi sudah lewat.

## Kalau ada masalah

| Yang terlihat | Coba ini |
|---|---|
| "Status batch sudah berubah" | Ada teman yang memakai batch yang sama. Muat ulang halaman. |
| "Terlalu banyak permintaan" | Banyak orang mencoba bersamaan dari Wi-Fi yang sama. Tunggu 1 menit. |
| "Saldo akun demo habis" | Hubungi tim. Kami akan mengisi ulang saldo testnet. |
| Loading lama atau "Tidak terhubung" | Jaringan Sepolia sedang lambat. Muat ulang, lalu tunggu ±30 detik. |

Kontrak di Etherscan (kode sumber terverifikasi): https://sepolia.etherscan.io/address/0x03b5b422b279170BFACDBcf582067Fde42475586#code
