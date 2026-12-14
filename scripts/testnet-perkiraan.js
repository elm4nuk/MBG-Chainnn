// Perkirakan kebutuhan Sepolia ETH SEBELUM deploy, tanpa menghabiskan saldo:
//   1. Jalankan deploy + seed Sepolia + 50 transaksi demo di blockchain Hardhat in-process, catat gas per akun.
//   2. Ambil harga gas Sepolia saat ini dari RPC (hanya membaca, tidak mengirim transaksi).
//   3. Kebutuhan = gas × harga × 2 (cadangan kalau harga gas naik).
//
//   npm run testnet:perkiraan
//
// Fungsi hitungPerkiraan() juga dipakai scripts/testnet-danai.js untuk menentukan target saldo tiap akun.
import { network } from 'hardhat';
import { createPublicClient, createWalletClient, custom, encodeDeployData, formatEther, formatGwei, getAddress, http } from 'viem';
import { fileURLToPath } from 'node:url';
import { kompilasi } from './compile.js';
import { bacaJson, muatEnv } from './util.js';
import { argumenDeploy } from '../client/mbgchain.js';
import { ADMIN_DEMO, PETUGAS_DEMO } from '../client/skenario-demo.js';
import { isiDataTestnet } from '../client/skenario-testnet.js';

export const RPC_SEPOLIA_PUBLIK = 'https://ethereum-sepolia-rpc.publicnode.com';
export const CADANGAN = 2n;

/** 50 transaksi demo = 10 alur lengkap (daftar, masak, ambil, terima, sajikan), dibagi rata ke dua dapur. */
const ALUR_DEMO = [
  { dapur: 'SPPG-CB-007', kurir: 'KUR-MLC-012', pic: 'PIC-RI03-021', sekolahId: 3, kali: 5 },
  { dapur: 'SPPG-PG-003', kurir: 'KUR-MLC-015', pic: 'PIC-RI05-004', sekolahId: 4, kali: 5 },
];

/** Gas per akun (deploy + seed + 50 transaksi demo), diukur di Hardhat in-process. */
export async function ukurGas() {
  const artefak = kompilasi();
  const { provider } = await network.connect('uji');
  const transport = custom(provider, { retryCount: 0 });
  const publik = createPublicClient({ transport, pollingInterval: 50 });
  const dompet = createWalletClient({ transport });
  const node = (await dompet.getAddresses()).map((a) => getAddress(a));
  const akun = { admin: node[0], petugas: Object.fromEntries(PETUGAS_DEMO.map((p, i) => [p.id, node[i + 1]])) };

  // Deploy dengan aturan waktu demo (angka waktu tidak memengaruhi gas).
  const args = argumenDeploy({ batasKonsumsi: 20 * 60, ambangPeringatan: 5 * 60 });
  const gasDeploy = await publik.estimateGas({ account: akun.admin, data: encodeDeployData({ abi: artefak.abi, bytecode: artefak.bytecode, args }) });
  const hash = await dompet.deployContract({ abi: artefak.abi, bytecode: artefak.bytecode, args, account: akun.admin, gas: (gasDeploy * 12n) / 10n, chain: null });
  const { contractAddress: alamat, gasUsed } = await publik.waitForTransactionReceipt({ hash });

  const gas = { seed: {}, demo: {} };
  gas.seed[ADMIN_DEMO.id] = Number(gasUsed);
  const hasil = await isiDataTestnet({ publik, dompet, alamat, abi: artefak.abi, akun });
  for (const [id, g] of Object.entries(hasil.gasPerAkun)) gas.seed[id] = (gas.seed[id] || 0) + g;

  const kirim = async (id, functionName, args) => {
    const p = { address: alamat, abi: artefak.abi, functionName, args, account: akun.petugas[id] };
    const est = await publik.estimateContractGas(p);
    const r = await publik.waitForTransactionReceipt({ hash: await dompet.writeContract({ ...p, gas: (est * 12n) / 10n, chain: null }) });
    gas.demo[id] = (gas.demo[id] || 0) + Number(r.gasUsed);
    return r;
  };
  let jumlahTx = 0;
  for (const a of ALUR_DEMO) {
    for (let k = 0; k < a.kali; k++) {
      await kirim(a.dapur, 'daftarkanBatch', [a.sekolahId, 'Nasi, ayam teriyaki, tumis buncis, pisang', 120]);
      const id = await publik.readContract({ address: alamat, abi: artefak.abi, functionName: 'jumlahBatch' });
      await kirim(a.dapur, 'catatSelesaiMasak', [id]);
      await kirim(a.kurir, 'ambilBatch', [id]);
      await kirim(a.pic, 'terimaBatch', [id, 120]);
      await kirim(a.pic, 'catatPenyajian', [id, 118]);
      jumlahTx += 5;
    }
  }
  return { gas, jumlahTxSeed: hasil.terkirim + 1, jumlahTxDemo: jumlahTx };
}

/** Harga gas Sepolia saat ini (wei per gas), dibaca dari RPC. */
export async function hargaGasSepolia(rpcUrl) {
  const publik = createPublicClient({ transport: http(rpcUrl, { retryCount: 2, timeout: 15_000 }) });
  const chainId = await publik.getChainId();
  if (chainId !== 11155111) throw new Error(`RPC ${new URL(rpcUrl).host} bukan Sepolia (chainId ${chainId}).`);
  const [blok, tip, riwayat] = await Promise.all([
    publik.getBlock(),
    publik.estimateMaxPriorityFeePerGas(),
    publik.getFeeHistory({ blockCount: 100, rewardPercentiles: [50] }),
  ]);
  // Harga maksimum yang dipasang viem saat mengirim: 2 × baseFee + tip. Ini batas atas yang benar-benar bisa terpakai.
  const harga = 2n * blok.baseFeePerGas + tip;
  const baseTertinggi = riwayat.baseFeePerGas.reduce((a, b) => (b > a ? b : a), 0n);
  return { harga, baseFee: blok.baseFeePerGas, tip, baseTertinggi, blok: Number(blok.number) };
}

/** Perkiraan lengkap: gas per akun × harga × cadangan. Hasil dalam wei (bigint). */
export async function hitungPerkiraan(rpcUrl) {
  const [{ gas, jumlahTxSeed, jumlahTxDemo }, h] = await Promise.all([ukurGas(), hargaGasSepolia(rpcUrl)]);
  const ids = [ADMIN_DEMO.id, ...PETUGAS_DEMO.map((p) => p.id)];
  const perAkun = Object.fromEntries(ids.map((id) => {
    const total = BigInt((gas.seed[id] || 0) + (gas.demo[id] || 0));
    return [id, { gasSeed: gas.seed[id] || 0, gasDemo: gas.demo[id] || 0, target: total * h.harga * CADANGAN }];
  }));
  const totalGas = Object.values(perAkun).reduce((s, a) => s + a.gasSeed + a.gasDemo, 0);
  const totalWei = Object.values(perAkun).reduce((s, a) => s + a.target, 0n);
  return { perAkun, totalGas, totalWei, jumlahTxSeed, jumlahTxDemo, ...h };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  muatEnv();
  const rpc = process.env.SEPOLIA_RPC_URL || RPC_SEPOLIA_PUBLIK;
  console.log(`Mengukur gas di Hardhat lokal, lalu membaca harga gas dari ${new URL(rpc).host} …\n`);
  const p = await hitungPerkiraan(rpc);
  const alamat = bacaJson('deployments/akun-demo-sepolia.json');
  const alamatDari = (id) => (id === ADMIN_DEMO.id ? alamat?.deployer?.akun : alamat?.petugas?.find((x) => x.id === id)?.akun) || '(belum dibuat)';
  const eth = (wei) => Number(formatEther(wei)).toFixed(9);

  console.log(`Harga gas Sepolia (blok ${p.blok.toLocaleString('id-ID')}): baseFee ${formatGwei(p.baseFee)} gwei + tip ${formatGwei(p.tip)} gwei`);
  console.log(`  dipakai untuk hitungan: 2 × baseFee + tip = ${formatGwei(p.harga)} gwei · baseFee tertinggi 100 blok terakhir ${formatGwei(p.baseTertinggi)} gwei\n`);
  console.log('Akun           Gas seed   Gas demo   Target saldo (×2)    Alamat');
  for (const [id, a] of Object.entries(p.perAkun)) {
    console.log(`${id.padEnd(13)} ${String(a.gasSeed).padStart(9)} ${String(a.gasDemo).padStart(10)}   ${eth(a.target).padStart(14)} ETH   ${alamatDari(id)}`);
  }
  console.log(`\nTotal: ${p.jumlahTxSeed} transaksi deploy+seed dan ${p.jumlahTxDemo} transaksi demo = ${p.totalGas.toLocaleString('id-ID')} gas`);
  console.log(`Kebutuhan dengan cadangan 2× pada harga sekarang: ${eth(p.totalWei)} Sepolia ETH`);
  for (const gwei of [1n, 10n]) {
    console.log(`  kalau harga gas naik ke ${gwei} gwei: ${eth(BigInt(p.totalGas) * gwei * 10n ** 9n * CADANGAN)} Sepolia ETH`);
  }
  process.exit(0); // Hardhat in-process masih membuka handle; script ini cukup sekali jalan
}
