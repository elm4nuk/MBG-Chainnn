// Verifikasi kode kontrak MBGChain di Sepolia Etherscan, supaya siapa pun (mis. dosen) bisa membaca kode
// Solidity-nya di tab "Contract" dan memanggil fungsi baca langsung dari Etherscan.
//   npm run testnet:verify
//
// Memakai Etherscan API V2 (satu API key untuk semua jaringan; chainid di URL memilih Sepolia) dengan format
// Standard JSON: sumber + setelan kompilasi dikirim persis seperti saat deploy (scripts/compile.js).
// Butuh ETHERSCAN_API_KEY di .env. Key tidak pernah dicetak.
import { kompilasi, inputStandar } from './compile.js';
import { bacaJson, muatEnv } from './util.js';

muatEnv();
const API = 'https://api.etherscan.io/v2/api';
const KUNCI = (process.env.ETHERSCAN_API_KEY || '').trim();
if (!KUNCI) {
  console.error('ETHERSCAN_API_KEY belum ada di .env.');
  console.error('Buat gratis di https://etherscan.io → login → API Keys → Add, lalu tambahkan baris ETHERSCAN_API_KEY=... di .env (simpan file).');
  process.exit(1);
}
const info = bacaJson('deployments/sepolia.json');
if (!info) {
  console.error('deployments/sepolia.json belum ada. Deploy dulu: npm run testnet:deploy');
  process.exit(1);
}

// Setelan sekarang harus sama dengan saat deploy; kalau kontrak sudah diubah sejak deploy, verifikasi pasti gagal.
const artefak = kompilasi();
if (artefak.compiler !== info.compiler || artefak.evmVersion !== info.evmVersion) {
  console.error(`Compiler sekarang (${artefak.compiler}, ${artefak.evmVersion}) berbeda dengan saat deploy (${info.compiler}, ${info.evmVersion}).`);
  process.exit(1);
}

/** Panggil API Etherscan. Pesan error dari API dicetak apa adanya (tidak memuat key). */
async function panggil(param, metode = 'GET') {
  const url = new URL(API);
  url.searchParams.set('chainid', String(info.chainId));
  const isi = new URLSearchParams({ ...param, apikey: KUNCI });
  const res = metode === 'GET'
    ? await fetch(`${url}&${isi}`)
    : await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: isi });
  if (!res.ok) throw new Error(`Etherscan HTTP ${res.status}`);
  return res.json();
}
const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));
const halaman = `https://sepolia.etherscan.io/address/${info.address}#code`;

// 1. Sudah terverifikasi? (aman dijalankan berulang)
const cek = await panggil({ module: 'contract', action: 'getsourcecode', address: info.address });
if (cek.status === '0' && /api key/i.test(cek.result)) {
  console.error(`API key ditolak Etherscan: ${cek.result}`);
  process.exit(1);
}
if (cek.result?.[0]?.SourceCode) {
  console.log(`✔ Kontrak ${info.address} sudah terverifikasi (${cek.result[0].ContractName}, ${cek.result[0].CompilerVersion}).`);
  console.log(`  ${halaman}`);
  process.exit(0);
}

// 2. Kirim permintaan verifikasi.
const versi = `v${info.compiler.replace(/\.Emscripten.*$/, '')}`; // 0.8.30+commit.73712a01.Emscripten.clang -> v0.8.30+commit.73712a01
console.log(`Mengirim verifikasi ${info.address} ke Sepolia Etherscan (${versi}, EVM ${info.evmVersion}, optimizer ${info.optimizer.runs} runs)…`);
let guid;
for (let coba = 1; ; coba++) {
  const kirim = await panggil({
    module: 'contract',
    action: 'verifysourcecode',
    contractaddress: info.address,
    sourceCode: JSON.stringify(inputStandar()),
    codeformat: 'solidity-standard-json-input',
    contractname: 'MBGChain.sol:MBGChain',
    compilerversion: versi,
    constructorArguements: info.constructorArgs.replace(/^0x/, ''), // ejaan "Arguements" memang begitu di API Etherscan
    licenseType: '3', // MIT (sesuai SPDX di MBGChain.sol)
  }, 'POST');
  if (kirim.status === '1') { guid = kirim.result; break; }
  if (/already verified/i.test(kirim.result)) {
    console.log(`✔ Sudah terverifikasi. ${halaman}`);
    process.exit(0);
  }
  // Kontrak yang baru di-deploy kadang belum dikenali Etherscan; tunggu lalu coba lagi.
  if (/unable to locate contractcode/i.test(kirim.result) && coba < 6) {
    console.log(`  Etherscan belum mengenali kontrak ini, coba lagi dalam 15 detik (${coba}/5)…`);
    await tunggu(15_000);
    continue;
  }
  console.error(`✗ Etherscan menolak permintaan: ${kirim.result}`);
  process.exit(1);
}

// 3. Tunggu hasil.
for (let i = 0; i < 24; i++) {
  await tunggu(5_000);
  const s = await panggil({ module: 'contract', action: 'checkverifystatus', guid });
  if (/pending/i.test(s.result)) continue;
  if (s.status === '1' || /already verified/i.test(s.result)) {
    console.log(`✔ Terverifikasi: ${s.result}`);
    console.log(`  ${halaman}`);
    process.exit(0);
  }
  console.error(`✗ Verifikasi gagal: ${s.result}`);
  process.exit(1);
}
console.error('Verifikasi belum selesai setelah 2 menit. Jalankan ulang perintah ini nanti untuk mengecek statusnya.');
process.exit(1);
