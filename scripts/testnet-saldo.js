// Tampilkan saldo Sepolia ETH akun deployer + 7 akun petugas demo, dibandingkan dengan targetnya.
//   npm run testnet:saldo
// Hanya membaca dari RPC, tidak mengirim transaksi. Alamat diambil dari kunci di .env (kunci tidak dicetak).
import { formatEther, formatGwei } from 'viem';
import { fileURLToPath } from 'node:url';
import { ADMIN_DEMO, PETUGAS_DEMO } from '../client/skenario-demo.js';
import { akunTestnet, muatEnv, sambungTestnet } from './util.js';
import { hitungPerkiraan, targetSaldo } from './testnet-perkiraan.js';

const RATA_GAS_TX = 60_000; // rata-rata gas satu aksi petugas dengan aturan gas lama (lihat tabel gas di README)

/** Daftar akun + saldo + target. Dipakai juga oleh testnet:danai. */
export async function bacaSaldo(t, akun) {
  const perkiraan = await hitungPerkiraan(t.publik, { dari: akun.admin.address });
  const { target, harga } = targetSaldo(perkiraan);
  const daftar = [
    { id: ADMIN_DEMO.id, nama: ADMIN_DEMO.nama, akun: akun.admin },
    ...PETUGAS_DEMO.map((p) => ({ id: p.id, nama: p.nama, akun: akun.petugas[p.id] })),
  ];
  const saldo = await Promise.all(daftar.map((d) => t.publik.getBalance({ address: d.akun.address })));
  return { daftar: daftar.map((d, i) => ({ ...d, saldo: saldo[i], target: target[d.id] })), harga, perkiraan };
}

export const eth = (wei) => Number(formatEther(wei)).toFixed(6);

export function cetakTabel({ daftar, harga, perkiraan }, t) {
  console.log(`Jaringan chainId ${t.chainId} lewat ${t.host}${t.publikRpc ? ' (RPC publik)' : ''} · blok ${perkiraan.blok.toLocaleString('id-ID')}`);
  console.log(`Harga gas sekarang ${formatGwei(perkiraan.harga)} gwei · target dihitung dengan ${formatGwei(harga)} gwei × cadangan 2\n`);
  console.log('Akun           Nama        Saldo (ETH)   Target (ETH)   Sisa ±tx   Status');
  for (const d of daftar) {
    const status = d.saldo === 0n ? '✗ kosong' : d.saldo >= d.target ? '✔ cukup' : '⚠ di bawah target';
    const sisaTx = perkiraan.harga > 0n ? d.saldo / (perkiraan.harga * BigInt(Math.ceil(RATA_GAS_TX * perkiraan.faktor))) : 0n;
    console.log(`${d.id.padEnd(13)} ${d.nama.padEnd(10)} ${eth(d.saldo).padStart(12)}   ${eth(d.target).padStart(12)}   ${String(sisaTx).padStart(8)}   ${status}`);
  }
  const deployer = daftar[0];
  if (t.etherscan(deployer.akun.address)) console.log(`\nDeployer di Etherscan: ${t.etherscan(deployer.akun.address)}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  muatEnv();
  const t = await sambungTestnet();
  const hasil = await bacaSaldo(t, await akunTestnet());
  cetakTabel(hasil, t);
  if (hasil.daftar[0].saldo === 0n) {
    console.log('\nSaldo deployer masih 0. Faucet kadang butuh beberapa menit; pastikan jaringan yang dipilih di faucet adalah Ethereum Sepolia.');
  } else if (hasil.daftar.slice(1).some((d) => d.saldo < d.target)) {
    console.log('\nAda akun petugas di bawah target. Jalankan: npm run testnet:danai');
  }
  process.exit(0); // Hardhat in-process (pengukur gas) masih membuka handle
}
