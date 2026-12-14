// Buat akun demo baru untuk testnet Sepolia: 1 deployer (admin BGN) + 7 petugas (lihat PETUGAS_DEMO).
//
//   npm run testnet:akun            buat kunci kalau belum ada; kalau sudah ada, hanya tampilkan alamatnya
//   npm run testnet:akun -- --ulang buat kunci BARU (kunci lama dipindah ke .env.lama-<waktu>, saldonya tidak hilang)
//
// Kunci privat HANYA ditulis ke .env (diabaikan git, izin 600) dan tidak pernah dicetak ke layar.
// Alamat publik ditulis ke deployments/akun-demo-sepolia.json (aman di-commit).
import fs from 'node:fs';
import path from 'node:path';
import { generatePrivateKey } from 'viem/accounts';
import { ADMIN_DEMO, ORGANISASI, PETUGAS_DEMO } from '../client/skenario-demo.js';
import { ROOT, akunTestnet, tulisJson } from './util.js';

const FILE_ENV = path.join(ROOT, '.env');
const ulang = process.argv.includes('--ulang');

/** Ganti (atau tambahkan) baris NAMA=nilai di teks .env tanpa menyentuh baris lain. */
function aturBaris(teks, nama, nilai) {
  const baris = `${nama}=${nilai}`;
  const pola = new RegExp(`^[ \\t]*${nama}[ \\t]*=.*$`, 'm');
  return pola.test(teks) ? teks.replace(pola, () => baris) : `${teks.replace(/\n*$/, '\n')}${baris}\n`;
}

// Kunci yang sudah ada dibaca langsung dari .env (bukan dari environment shell) supaya yang diperiksa memang file ini.
const isiEnv = fs.existsSync(FILE_ENV)
  ? fs.readFileSync(FILE_ENV, 'utf8')
  : fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
const nilaiDi = (nama) => isiEnv.match(new RegExp(`^[ \\t]*${nama}[ \\t]*=[ \\t]*'?(.*?)'?[ \\t]*$`, 'm'))?.[1] || '';
const sudahAda = Boolean(nilaiDi('DEPLOYER_KEY') || nilaiDi('AKUN_DEMO_KEYS'));

if (sudahAda && ulang) {
  const cadangan = `.env.lama-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  fs.copyFileSync(FILE_ENV, path.join(ROOT, cadangan));
  fs.chmodSync(path.join(ROOT, cadangan), 0o600);
  console.log(`Kunci lama disalin ke ${cadangan} (diabaikan git). Saldo di akun lama bisa dipindahkan manual kalau perlu.`);
}

if (!sudahAda || ulang) {
  let teks = isiEnv;
  teks = aturBaris(teks, 'DEPLOYER_KEY', generatePrivateKey());
  const kunci = Object.fromEntries(PETUGAS_DEMO.map((p) => [p.id, generatePrivateKey()]));
  teks = aturBaris(teks, 'AKUN_DEMO_KEYS', `'${JSON.stringify(kunci)}'`);
  fs.writeFileSync(FILE_ENV, teks, { mode: 0o600 });
  fs.chmodSync(FILE_ENV, 0o600); // file lama juga dipaksa hanya bisa dibaca pemiliknya
  console.log(`✔ ${1 + PETUGAS_DEMO.length} kunci baru ditulis ke .env (tidak ditampilkan di sini, jangan dibagikan).`);
} else {
  console.log('Kunci akun demo sudah ada di .env, tidak dibuat ulang. (Pakai --ulang untuk membuat kunci baru.)');
}

// Baca ulang dari file yang baru ditulis, lalu turunkan alamat publiknya.
for (const nama of ['DEPLOYER_KEY', 'AKUN_DEMO_KEYS', 'PRIVATE_KEY']) delete process.env[nama];
const isiBaru = fs.readFileSync(FILE_ENV, 'utf8');
for (const nama of ['DEPLOYER_KEY', 'AKUN_DEMO_KEYS']) {
  process.env[nama] = isiBaru.match(new RegExp(`^[ \\t]*${nama}[ \\t]*=[ \\t]*'?(.*?)'?[ \\t]*$`, 'm'))?.[1] || '';
}
const akun = await akunTestnet();
const kurang = PETUGAS_DEMO.filter((p) => !akun.petugas[p.id]);
if (kurang.length) {
  console.error(`AKUN_DEMO_KEYS belum memuat: ${kurang.map((p) => p.id).join(', ')}. Jalankan: npm run testnet:akun -- --ulang`);
  process.exit(1);
}

const namaOrg = Object.fromEntries(ORGANISASI.map(([k, , n]) => [k, n]));
const data = {
  catatan: 'Alamat publik akun demo testnet Sepolia. Kunci privatnya hanya ada di .env lokal dan Environment Variables Vercel.',
  jaringan: 'sepolia',
  chainId: 11155111,
  deployer: { ...ADMIN_DEMO, akun: akun.admin.address },
  petugas: PETUGAS_DEMO.map((p) => ({ id: p.id, nama: p.nama, organisasi: namaOrg[p.org], akun: akun.petugas[p.id].address })),
};
const file = tulisJson('deployments/akun-demo-sepolia.json', data);

console.log('');
console.log(`Deployer / admin BGN : ${data.deployer.akun}   ← isi Sepolia ETH dari faucet ke alamat ini`);
for (const p of data.petugas) console.log(`  ${p.id.padEnd(13)} ${p.nama.padEnd(9)} ${p.akun}`);
console.log(`\nAlamat publik disimpan di ${path.relative(ROOT, file)}.`);
console.log('Langkah berikut: npm run testnet:perkiraan  (hitung kebutuhan Sepolia ETH)');
