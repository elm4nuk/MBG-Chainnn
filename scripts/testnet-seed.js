// Isi kontrak MBGChain di Sepolia dengan data demo: 6 organisasi, 7 petugas, 7 batch di berbagai status.
//   npm run testnet:seed              kirim transaksi yang belum ada
//   npm run testnet:seed -- --coba    hanya tampilkan rencana, tidak mengirim apa pun
//
// Bisa DILANJUTKAN: kalau terputus (RPC macet, saldo habis), jalankan ulang. Keadaan kontrak dibaca dulu, lalu hanya
// transaksi yang belum tercatat yang dikirim (lihat client/skenario-testnet.js). Jam di testnet tidak bisa dimajukan,
// jadi batch B-0002 ("Diterima") baru menjadi contoh "lewat batas" setelah batas demo (DEMO_BATAS_MENIT) lewat.
//
// Kunci dari .env (DEPLOYER_KEY, AKUN_DEMO_KEYS) dan tidak pernah dicetak. Hasil untuk layar Masuk ditulis ke
// frontend/public/akun-demo-sepolia.json (hanya alamat publik, aman di-commit).
//
// Uji di Hardhat lokal tanpa Sepolia ETH: TESTNET_UJI_LOKAL=1 SEPOLIA_RPC_URL=http://127.0.0.1:8545 \
//   node scripts/testnet-seed.js --deployment <file.json>
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, akunTestnet, muatEnv, sambungTestnet, tulisJson } from './util.js';
import { MBGChainClient } from '../client/mbgchain.js';
import { isiDataTestnet } from '../client/skenario-testnet.js';
import { formatEther } from 'viem';
import { buatLayananBukti, penyimpananSupabase } from '../server/bukti.js';
import { penyimpananDisk } from '../server/bukti-disk.js';

muatEnv();
const COBA = process.argv.includes('--coba');
const pakaiDeployment = process.argv.includes('--deployment');
const argDeployment = process.argv[process.argv.indexOf('--deployment') + 1];
const eth = (wei) => Number(formatEther(wei)).toFixed(6);
const gagal = (...baris) => {
  for (const b of baris) console.error(b);
  process.exit(1);
};

const t = await sambungTestnet().catch((e) => gagal(`✗ ${e.shortMessage || e.message}`));
const sepolia = t.chainId === 11155111;
const linkTx = (hash) => (sepolia ? `https://sepolia.etherscan.io/tx/${hash}` : hash);

// 1. Kontrak yang akan diisi. --deployment hanya untuk uji lokal, supaya Sepolia selalu memakai file resmi.
if (pakaiDeployment && (sepolia || !argDeployment)) gagal('--deployment <file> hanya untuk uji lokal (TESTNET_UJI_LOKAL=1).');
const fileDep = pakaiDeployment ? path.resolve(argDeployment) : path.join(ROOT, 'deployments/sepolia.json');
const dep = fs.existsSync(fileDep) ? JSON.parse(fs.readFileSync(fileDep, 'utf8')) : null;
if (!dep) gagal(`${path.relative(ROOT, fileDep)} belum ada. Deploy dulu: npm run testnet:deploy`);
if (Number(dep.chainId) !== t.chainId) gagal(`Deployment untuk chainId ${dep.chainId}, tapi RPC ${t.host} adalah chainId ${t.chainId}.`);
if (!(await t.publik.getCode({ address: dep.address }))) gagal(`Tidak ada kontrak di ${dep.address} pada jaringan ini.`);

const akun = await akunTestnet().catch((e) => gagal(`✗ ${e.message}`));

// Foto bukti contoh: di Sepolia wajib ke Supabase (database yang sama dengan Vercel), supaya semua penguji melihatnya.
// Uji lokal memakai disk. Foto diunggah tepat sebelum transaksi yang mencatat hash-nya.
if (sepolia && !COBA && (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY)) {
  gagal('✗ SUPABASE_URL dan SUPABASE_SECRET_KEY belum ada di .env. Foto bukti seed disimpan di Supabase (lihat docs/VERCEL-ENV.md).');
}
const penyimpanan = process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY
  ? penyimpananSupabase({ url: process.env.SUPABASE_URL, kunci: process.env.SUPABASE_SECRET_KEY, bucket: process.env.SUPABASE_BUCKET || undefined })
  : penyimpananDisk();
const layananBukti = buatLayananBukti({ penyimpanan, kontrak: dep.address, chainId: t.chainId });
const unggahFoto = async ({ batch, tahap, akun: alamatAkun }) => {
  const bytes = fs.readFileSync(path.join(ROOT, 'frontend/public/contoh-foto', `${tahap}.jpg`));
  const { hash } = await layananBukti.unggah({ bytes, batch, tahap, akun: alamatAkun });
  console.log(`      foto ${tahap} B-${String(batch).padStart(4, '0')} → ${penyimpanan.jenis} · ${hash.slice(0, 12)}…`);
  return hash;
};
const benihan = { publik: t.publik, dompet: t.dompet, alamat: dep.address, abi: dep.abi, akun, unggahFoto };

// 2. Susun rencana dulu (tanpa mengirim), lalu pastikan setiap akun pengirim punya saldo.
console.log(`Kontrak ${dep.address} · chainId ${t.chainId} lewat ${t.host}${t.publikRpc ? ' (RPC publik)' : ''}`);
const { rencana } = await isiDataTestnet({ ...benihan, coba: true }).catch((e) => gagal(`✗ ${e.message}`));
const perAkun = new Map();
for (const r of rencana) {
  const a = perAkun.get(r.idAkun) || { alamat: r.alamat, jumlah: 0 };
  a.jumlah += 1;
  perAkun.set(r.idAkun, a);
}

if (rencana.length) {
  console.log(`\n${rencana.length} transaksi belum tercatat:`);
  for (const [id, a] of perAkun) {
    a.saldo = await t.publik.getBalance({ address: a.alamat });
    console.log(`  ${id.padEnd(13)} ${String(a.jumlah).padStart(2)} tx   saldo ${eth(a.saldo)} ETH`);
  }
  const kosong = [...perAkun].filter(([, a]) => a.saldo === 0n).map(([id]) => id);
  if (kosong.length) gagal(`\n✗ Saldo akun ${kosong.join(', ')} masih 0. Jalankan dulu: npm run testnet:danai`);
}
if (COBA) {
  for (const r of rencana) console.log(`  · ${r.ket}`);
  console.log('\n(--coba) Tidak ada transaksi yang dikirim.');
  process.exit(0);
}

// 3. Kirim. Setiap transaksi ditunggu sampai tercatat (Sepolia ±12–30 detik) sebelum yang berikutnya.
let hasil;
if (rencana.length) {
  console.log(`\nMengirim (Sepolia butuh ±12–30 detik per transaksi, total ±${Math.ceil((rencana.length * 20) / 60)} menit)…`);
  try {
    hasil = await isiDataTestnet({
      ...benihan,
      kabar: (pesan, tx) => console.log(tx ? `  ✔ ${pesan}\n      ${linkTx(tx.hash)}` : `  ${pesan}`),
    });
  } catch (e) {
    const pesan = e.shortMessage || e.message;
    gagal(
      `\n✗ Berhenti: ${pesan}`,
      /insufficient funds|saldo/i.test(pesan) ? '  Saldo akun kurang. Jalankan npm run testnet:danai, lalu ulangi npm run testnet:seed.' : '',
      '  Transaksi yang sudah tercatat aman. Jalankan ulang npm run testnet:seed untuk melanjutkan.',
    );
  }
} else {
  console.log('\n✔ Data demo sudah lengkap, tidak ada transaksi baru.');
  hasil = await isiDataTestnet(benihan); // hanya membaca, mengembalikan akunDemo + idBatch
}

// 4. Akun demo untuk layar Masuk (alamat publik saja). Uji lokal tidak menimpa file Sepolia.
if (sepolia) {
  tulisJson('frontend/public/akun-demo-sepolia.json', hasil.akunDemo);
  console.log('\nAkun login demo ditulis ke frontend/public/akun-demo-sepolia.json');
}

// 5. Ringkasan, dibaca lewat klien yang sama dengan front-end.
const klien = MBGChainClient.hubungkan({ request: (a) => t.publik.request(a) }, dep);
const waktu = await klien.aturanWaktu();
const sekarang = await klien.waktuChain();
const jam = (d) => new Date(d * 1000).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
const ringkas = [];
for (const id of hasil.idBatch) {
  const b = await klien.batch(id);
  let batas = '—';
  if (!b.selesai && b.batasKonsumsi) {
    batas = b.kelayakan === 3 ? `${jam(b.batasKonsumsi)} · lewat ${Math.round((sekarang - b.batasKonsumsi) / 60)} menit`
      : `${jam(b.batasKonsumsi)} · sisa ${Math.round(b.sisaDetik / 60)} menit`;
  }
  ringkas.push({ batch: b.kode, sekolah: b.sekolah, status: b.statusTeks, kelayakan: b.selesai ? '—' : b.kelayakanTeks, 'batas konsumsi': batas, insiden: b.jumlahInsiden });
}
console.log(`\nBatas konsumsi kontrak ini: ${Math.round(waktu.batasKonsumsi / 60)} menit (peringatan ${Math.round(waktu.ambangPeringatan / 60)} menit sebelumnya)`);
console.table(ringkas);
if (sepolia) console.log(`Lihat semua transaksi: https://sepolia.etherscan.io/address/${dep.address}`);
process.exit(0); // polling viem kadang masih membuka handle; script ini cukup sekali jalan
