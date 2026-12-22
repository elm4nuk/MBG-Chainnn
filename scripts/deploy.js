// Deploy MBGChain dengan viem, lalu simpan alamat + ABI ke deployments/<jaringan>.json
// agar bisa dipakai front-end (React), script seed, dan script demo.
//
//   Lokal (default) : RPC_URL=http://127.0.0.1:8545  -> akun pertama node menjadi admin BGN
//   Testnet Sepolia : npm run testnet:deploy  (= deploy.js --testnet). RPC dari SEPOLIA_RPC_URL (kosong = RPC publik),
//                     kunci dari DEPLOYER_KEY (npm run testnet:akun; PRIVATE_KEY lama tetap diterima).
//                     --coba hanya memeriksa dan memperkirakan gas; --ulang mengizinkan deploy kontrak Sepolia baru.
//
// Aturan waktu (argumen constructor): jaringan lokal selalu memakai aturan BGN (4 jam, peringatan 60 menit).
// Jaringan lain (testnet demo) memakai DEMO_BATAS_MENIT / DEMO_AMBANG_MENIT dari .env (bawaan 20 / 5 menit),
// supaya kondisi "mendekati batas" dan "lewat batas" bisa diperlihatkan dalam hitungan menit.
import fs from 'node:fs';
import path from 'node:path';
import { createPublicClient, createWalletClient, defineChain, encodeAbiParameters, encodeDeployData, formatEther, getAddress, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ROOT, RPC_SEPOLIA_PUBLIK, bacaJson, muatEnv, namaJaringan, tulisJson } from './util.js';
import { WAKTU_BAWAAN, argumenDeploy, teksDurasi } from '../client/mbgchain.js';

muatEnv();
const TESTNET = process.argv.includes('--testnet');
const COBA = process.argv.includes('--coba');
const RPC_URL = TESTNET ? process.env.SEPOLIA_RPC_URL || RPC_SEPOLIA_PUBLIK : process.env.RPC_URL || 'http://127.0.0.1:8545';
const hostRpc = new URL(RPC_URL).host; // URL lengkap bisa berisi API key, jadi yang dicetak hanya host-nya
const BATAS_GAS_TX = 16_777_216n; // batas gas per transaksi di Ethereum sejak hardfork Osaka (EIP-7825)
const artefak = bacaJson('build/MBGChain.json');
if (!artefak) {
  console.error('build/MBGChain.json belum ada. Jalankan: npm run compile');
  process.exit(1);
}

const transport = http(RPC_URL, { retryCount: TESTNET ? 2 : 0, timeout: TESTNET ? 30_000 : 10_000 });
const publik = createPublicClient({ transport, pollingInterval: TESTNET ? 3_000 : 250 });
let chainId;
try {
  chainId = await publik.getChainId();
} catch {
  console.error(TESTNET ? `Tidak bisa terhubung ke RPC ${hostRpc}. Periksa SEPOLIA_RPC_URL di .env.` : `Tidak bisa terhubung ke ${RPC_URL}. Sudah menjalankan "npm run chain"?`);
  process.exit(1);
}
const jaringan = namaJaringan(chainId);
if (TESTNET && jaringan !== 'sepolia') {
  console.error(`RPC ${hostRpc} bukan Sepolia (chainId ${chainId}). Deploy dibatalkan.`);
  process.exit(1);
}
if (TESTNET && bacaJson('deployments/sepolia.json') && !process.argv.includes('--ulang')) {
  const lama = bacaJson('deployments/sepolia.json');
  console.error(`Kontrak Sepolia sudah ada di ${lama.address} (deployments/sepolia.json).`);
  console.error('Deploy ulang membuat kontrak BARU yang kosong dan alamat lama tidak dipakai lagi oleh aplikasi.');
  console.error('Kalau memang itu yang diinginkan: npm run testnet:deploy -- --ulang');
  process.exit(1);
}
const chain = defineChain({ id: chainId, name: jaringan, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [RPC_URL] } } });
const dompet = createWalletClient({ chain, transport });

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
let batasGas = (gas * 12n) / 10n;
if (batasGas > BATAS_GAS_TX) batasGas = gas > BATAS_GAS_TX ? gas : BATAS_GAS_TX;
const harga = await publik.estimateFeesPerGas();
const saldo = await publik.getBalance({ address: alamatAdmin });
console.log(`  perkiraan gas ${gas.toLocaleString('id-ID')} · biaya maksimal ±${formatEther(batasGas * harga.maxFeePerGas)} ETH · saldo deployer ${formatEther(saldo)} ETH`);
if (saldo < batasGas * harga.maxFeePerGas) {
  console.error('Saldo deployer tidak cukup untuk deploy. Isi dari faucet, lalu cek: npm run testnet:saldo');
  process.exit(1);
}
if (COBA) {
  console.log('(--coba) Tidak ada transaksi yang dikirim.');
  process.exit(0);
}
const txHash = await dompet.deployContract({ abi: artefak.abi, bytecode: artefak.bytecode, args, account: admin, gas: batasGas });
console.log(`  transaksi dikirim : ${txHash}`);
if (TESTNET) console.log(`  menunggu tercatat di blok (±12–30 detik): https://sepolia.etherscan.io/tx/${txHash}`);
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
  // Untuk verifikasi Etherscan: setelan kompilasi harus sama persis dengan saat deploy.
  compiler: artefak.compiler,
  evmVersion: artefak.evmVersion,
  optimizer: artefak.optimizer,
  constructorArgs: encodeAbiParameters(artefak.abi.find((x) => x.type === 'constructor').inputs, args),
  abi: artefak.abi,
};
const file = tulisJson(`deployments/${jaringan}.json`, info);
// Salinan untuk aplikasi React (dibaca saat aplikasi dibuka). Lokal: kontrak.json (diabaikan git, berubah tiap deploy).
// Sepolia: kontrak-sepolia.json, di-commit supaya ikut ter-build di Vercel. Isinya publik (alamat + ABI).
if (fs.existsSync(path.join(ROOT, 'frontend'))) {
  const untukApp = {
    jaringan, chainId, address: info.address, blockNumber: info.blockNumber,
    batasKonsumsi: waktu.batasKonsumsi, ambangPeringatan: waktu.ambangPeringatan, batasMenit: waktu.batasKonsumsi / 60, abi: info.abi,
  };
  if (jaringan === 'lokal') tulisJson('frontend/public/kontrak.json', untukApp);
  if (jaringan === 'sepolia') tulisJson('frontend/public/kontrak-sepolia.json', untukApp);
}

// Cek koneksi: baca kembali data dari kontrak yang baru di-deploy. RPC publik = banyak node di balik load balancer;
// node yang menjawab bisa beberapa blok tertinggal dan belum "melihat" kontraknya, jadi dicoba ulang sebentar.
const baca = async (functionName) => {
  for (let coba = 1; ; coba += 1) {
    try {
      return await publik.readContract({ address: info.address, abi: artefak.abi, functionName });
    } catch (e) {
      if (coba >= 8) throw e;
      await new Promise((r) => setTimeout(r, 4_000));
    }
  }
};
const [adminTerbaca, batas] = await Promise.all([baca('admin'), baca('BATAS_KONSUMSI')]);
console.log(`✔ MBGChain ter-deploy di ${info.address}`);
console.log(`  blok ${info.blockNumber} · gas ${info.gasUsed.toLocaleString('id-ID')} · admin terbaca ${adminTerbaca}`);
console.log(`  BATAS_KONSUMSI terbaca dari kontrak = ${teksDurasi(Number(batas))}`);
const salinan = { lokal: ' (+ frontend/public/kontrak.json)', sepolia: ' (+ frontend/public/kontrak-sepolia.json)' }[jaringan] || '';
console.log(`  alamat + ABI disimpan di ${path.relative(ROOT, file)}${salinan}`);
if (jaringan === 'sepolia') {
  console.log(`  Etherscan: https://sepolia.etherscan.io/address/${info.address}`);
  console.log('  Langkah berikut: npm run testnet:verify, lalu npm run testnet:seed');
}
