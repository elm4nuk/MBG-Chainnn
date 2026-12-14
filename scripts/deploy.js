// Deploy MBGChain dengan viem, lalu simpan alamat + ABI ke deployments/<jaringan>.json
// agar bisa dipakai front-end (React), script seed, dan script demo.
//
//   Lokal (default) : RPC_URL=http://127.0.0.1:8545  -> akun pertama node menjadi admin BGN
//   Testnet Sepolia : isi RPC_URL dan DEPLOYER_KEY di file .env (npm run testnet:akun; PRIVATE_KEY lama tetap diterima)
//
// Aturan waktu (argumen constructor): jaringan lokal selalu memakai aturan BGN (4 jam, peringatan 60 menit).
// Jaringan lain (testnet demo) memakai DEMO_BATAS_MENIT / DEMO_AMBANG_MENIT dari .env (bawaan 20 / 5 menit),
// supaya kondisi "mendekati batas" dan "lewat batas" bisa diperlihatkan dalam hitungan menit.
import fs from 'node:fs';
import path from 'node:path';
import { createPublicClient, createWalletClient, defineChain, encodeDeployData, getAddress, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ROOT, bacaJson, muatEnv, namaJaringan, tulisJson } from './util.js';
import { WAKTU_BAWAAN, argumenDeploy, teksDurasi } from '../client/mbgchain.js';

muatEnv();
const RPC_URL = process.env.RPC_URL || 'http://127.0.0.1:8545';
const artefak = bacaJson('build/MBGChain.json');
if (!artefak) {
  console.error('build/MBGChain.json belum ada. Jalankan: npm run compile');
  process.exit(1);
}

const publik = createPublicClient({ transport: http(RPC_URL, { retryCount: 0 }), pollingInterval: 250 });
let chainId;
try {
  chainId = await publik.getChainId();
} catch {
  console.error(`Tidak bisa terhubung ke ${RPC_URL}. Sudah menjalankan "npm run chain"?`);
  process.exit(1);
}
const jaringan = namaJaringan(chainId);
const chain = defineChain({ id: chainId, name: jaringan, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [RPC_URL] } } });
const dompet = createWalletClient({ chain, transport: http(RPC_URL, { retryCount: 0 }) });

let admin;
// Kunci deployer testnet hanya dipakai di luar jaringan lokal, supaya .env yang sudah berisi kunci Sepolia
// tidak mengganggu "npm run demo:start" (akun Hardhat lokal sudah terbuka dan punya saldo).
const kunciDeployer = jaringan === 'lokal' ? '' : process.env.DEPLOYER_KEY || process.env.PRIVATE_KEY;
if (kunciDeployer) {
  const kunci = kunciDeployer.startsWith('0x') ? kunciDeployer : `0x${kunciDeployer}`;
  admin = privateKeyToAccount(kunci);                // transaksi ditandatangani lokal oleh viem
} else {
  admin = getAddress((await dompet.getAddresses())[0]); // akun yang dikelola node lokal
}
const alamatAdmin = typeof admin === 'string' ? admin : admin.address;

/** Aturan waktu untuk deploy ini (detik). Dicek di sini dulu supaya kesalahan isi .env tidak menghabiskan gas. */
function aturanWaktuDeploy() {
  if (jaringan === 'lokal') return WAKTU_BAWAAN;
  const menit = (nama, bawaan) => {
    const isi = process.env[nama];
    const n = isi === undefined || isi === '' ? bawaan : Number(isi);
    if (!Number.isInteger(n) || n <= 0) {
      console.error(`${nama} harus bilangan bulat menit > 0 (sekarang: "${isi}").`);
      process.exit(1);
    }
    return n * 60;
  };
  const w = { batasKonsumsi: menit('DEMO_BATAS_MENIT', 20), ambangPeringatan: menit('DEMO_AMBANG_MENIT', 5) };
  if (w.ambangPeringatan >= w.batasKonsumsi) {
    console.error('DEMO_AMBANG_MENIT harus lebih kecil dari DEMO_BATAS_MENIT.');
    process.exit(1);
  }
  return w;
}
const waktu = aturanWaktuDeploy();
const args = argumenDeploy(waktu);
console.log(`Deploy MBGChain ke jaringan ${jaringan} (chainId ${chainId}) dari akun admin ${alamatAdmin}`);
console.log(`  aturan waktu: batas konsumsi ${teksDurasi(waktu.batasKonsumsi)}, peringatan ${teksDurasi(waktu.ambangPeringatan)} sebelum batas`);

const gas = await publik.estimateGas({ account: admin, data: encodeDeployData({ abi: artefak.abi, bytecode: artefak.bytecode, args }) });
const txHash = await dompet.deployContract({ abi: artefak.abi, bytecode: artefak.bytecode, args, account: admin, gas: (gas * 12n) / 10n });
console.log(`  transaksi dikirim : ${txHash}`);
const receipt = await publik.waitForTransactionReceipt({ hash: txHash });
if (receipt.status !== 'success' || !receipt.contractAddress) {
  console.error('Deploy gagal dieksekusi di jaringan.');
  process.exit(1);
}

const info = {
  jaringan,
  chainId,
  // URL RPC testnet (Alchemy/Infura) bisa berisi API key, jadi hanya alamat node lokal yang disimpan.
  ...(jaringan === 'lokal' && { rpcUrl: RPC_URL }),
  address: getAddress(receipt.contractAddress),
  admin: alamatAdmin,
  txHash,
  blockNumber: Number(receipt.blockNumber),
  gasUsed: Number(receipt.gasUsed),
  batasKonsumsi: waktu.batasKonsumsi,
  ambangPeringatan: waktu.ambangPeringatan,
  waktuDeploy: new Date().toISOString(),
  compiler: artefak.compiler,
  evmVersion: artefak.evmVersion,
  abi: artefak.abi,
};
const file = tulisJson(`deployments/${jaringan}.json`, info);
// Salinan untuk aplikasi React (dibaca saat aplikasi dibuka): hanya untuk jaringan lokal.
if (jaringan === 'lokal' && fs.existsSync(path.join(ROOT, 'frontend'))) {
  tulisJson('frontend/public/kontrak.json', { jaringan, chainId, address: info.address, blockNumber: info.blockNumber, batasKonsumsi: waktu.batasKonsumsi, abi: info.abi });
}

// Cek koneksi: baca kembali data dari kontrak yang baru di-deploy.
const baca = (functionName) => publik.readContract({ address: info.address, abi: artefak.abi, functionName });
const [adminTerbaca, batas] = await Promise.all([baca('admin'), baca('BATAS_KONSUMSI')]);
console.log(`✔ MBGChain ter-deploy di ${info.address}`);
console.log(`  blok ${info.blockNumber} · gas ${info.gasUsed.toLocaleString('id-ID')} · admin terbaca ${adminTerbaca}`);
console.log(`  BATAS_KONSUMSI terbaca dari kontrak = ${teksDurasi(Number(batas))}`);
console.log(`  alamat + ABI disimpan di ${path.relative(ROOT, file)}${jaringan === 'lokal' ? ' (+ frontend/public/kontrak.json)' : ''}`);
