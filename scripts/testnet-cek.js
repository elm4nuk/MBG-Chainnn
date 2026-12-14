// Cek cepat demo testnet yang sudah online (Vercel) atau lokal (npm run testnet:dev), hijau/merah per langkah.
//   npm run testnet:cek -- https://mbg-chainnn.vercel.app            hanya membaca (gratis)
//   npm run testnet:cek -- https://mbg-chainnn.vercel.app --tulis    + 1 transaksi uji: dapur mendaftarkan batch
//
// Memakai klien yang sama dengan aplikasi (client/mbgchain.js) lewat /rpc, jadi yang diuji persis jalur browser.
import { MBGChainClient } from '../client/mbgchain.js';

const url = (process.argv[2] || '').replace(/\/$/, '');
if (!/^https?:\/\//.test(url)) {
  console.error('Pakai: npm run testnet:cek -- <URL aplikasi> [--tulis]');
  process.exit(1);
}
const TULIS = process.argv.includes('--tulis');
let merah = 0;
async function cek(nama, fn) {
  try {
    const ket = await fn();
    console.log(`✔ ${nama}${ket ? ` · ${ket}` : ''}`);
    return true;
  } catch (e) {
    merah += 1;
    console.log(`✗ ${nama} · ${e.message}`);
    return false;
  }
}
const ambil = async (jalur) => {
  const r = await fetch(`${url}${jalur}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`${jalur} → HTTP ${r.status}`);
  return r.json();
};

let kontrak, akun, klien;
await cek('Halaman aplikasi', async () => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return `HTTP ${r.status}`;
});
await cek('kontrak-sepolia.json', async () => {
  kontrak = await ambil('/kontrak-sepolia.json');
  return `${kontrak.address} · chainId ${kontrak.chainId}`;
});
await cek('akun-demo-sepolia.json', async () => {
  akun = await ambil('/akun-demo-sepolia.json');
  if (JSON.stringify(akun).match(/[0-9a-f]{64}/i)) throw new Error('file publik memuat sesuatu yang mirip kunci privat!');
  return `${akun.petugas.length} petugas`;
});
await cek('Relayer /rpc', async () => {
  const info = await ambil('/rpc');
  if (!info.akunDemo) throw new Error(JSON.stringify(info).slice(0, 160));
  return `${info.akunDemo} akun demo · kode akses ${info.kodeDemo ? 'aktif' : 'tidak dipakai'}`;
});
if (kontrak) {
  klien = MBGChainClient.hubungkan(`${url}/rpc`, kontrak);
  await cek('Relayer menolak metode berbahaya (eth_sign)', async () => {
    const r = await fetch(`${url}/rpc`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_sign', params: [] }) });
    const j = await r.json();
    if (!j.error) throw new Error('eth_sign tidak ditolak');
    return j.error.message;
  });
  await cek('Kontrak terbaca lewat relayer', async () => {
    const w = await klien.aturanWaktu();
    return `batas konsumsi ${w.batasKonsumsi / 60} menit · ${(await klien.semuaBatch()).length} batch`;
  });
  await cek('Event dibaca per potongan (daftar petugas)', async () => `${(await klien.daftarPetugas()).length} petugas terdaftar`);
}
if (TULIS && klien && akun) {
  await cek('Transaksi uji: dapur mendaftarkan batch', async () => {
    await klien.masuk(akun.petugas.find((p) => p.id === 'SPPG-CB-007').akun);
    const t0 = Date.now();
    const b = await klien.daftarkanBatch(3, 'Nasi, sayur sop, ayam goreng, pisang (cek otomatis)', 10);
    return `B-${String(b.event.BatchDidaftarkan.id).padStart(4, '0')} dalam ${((Date.now() - t0) / 1000).toFixed(0)} dtk · https://sepolia.etherscan.io/tx/${b.txHash}`;
  });
}
console.log(merah ? `\n${merah} langkah merah.` : '\nSemua hijau.');
process.exit(merah ? 1 : 0);
