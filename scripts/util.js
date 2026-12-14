// Utilitas kecil yang dipakai bersama oleh script compile, deploy, seed, dan demo.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Membaca file .env (jika ada) tanpa dependensi tambahan. Nilai di environment tetap diutamakan. */
export function muatEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const baris of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = baris.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

export function bacaJson(rel) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function tulisJson(rel, data) {
  const file = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  return file;
}

/** Nama file deployment per jaringan: deployments/<nama>.json */
export function namaJaringan(chainId) {
  return { 1337: 'lokal', 31337: 'lokal', 11155111: 'sepolia' }[Number(chainId)] || `chain-${chainId}`;
}

// ---------------------------------------------------------------- Akun demo testnet (kunci di .env, tidak pernah di-commit)

const POLA_KUNCI = /^0x[0-9a-fA-F]{64}$/;

/**
 * Baca kunci akun demo testnet dari environment (.env lokal atau Environment Variables Vercel):
 *   DEPLOYER_KEY      kunci admin BGN / deployer (PRIVATE_KEY lama tetap diterima)
 *   AKUN_DEMO_KEYS    JSON {"SPPG-CB-007":"0x…", …}
 * Hasil berisi objek akun viem (bisa menandatangani). Jangan pernah mencetak isinya.
 */
export async function akunTestnet({ wajib = true } = {}) {
  const { privateKeyToAccount } = await import('viem/accounts');
  const rapikan = (k) => (k && !k.startsWith('0x') ? `0x${k}` : k);
  const kunciAdmin = rapikan(process.env.DEPLOYER_KEY || process.env.PRIVATE_KEY);
  let kunciPetugas = {};
  try {
    kunciPetugas = process.env.AKUN_DEMO_KEYS ? JSON.parse(process.env.AKUN_DEMO_KEYS) : {};
  } catch {
    throw new Error('AKUN_DEMO_KEYS di .env bukan JSON yang valid. Jalankan ulang: npm run testnet:akun');
  }
  if (!kunciAdmin || !Object.keys(kunciPetugas).length) {
    if (!wajib) return null;
    throw new Error('DEPLOYER_KEY / AKUN_DEMO_KEYS belum ada di .env. Jalankan dulu: npm run testnet:akun');
  }
  const jadiAkun = (nama, k) => {
    if (!POLA_KUNCI.test(rapikan(k))) throw new Error(`Format kunci ${nama} di .env tidak valid (harus 0x + 64 hex).`);
    return privateKeyToAccount(rapikan(k));
  };
  return {
    admin: jadiAkun('DEPLOYER_KEY', kunciAdmin),
    petugas: Object.fromEntries(Object.entries(kunciPetugas).map(([id, k]) => [id, jadiAkun(id, k)])),
  };
}

export const RPC_SEPOLIA_PUBLIK = 'https://ethereum-sepolia-rpc.publicnode.com';

/**
 * Sambungan ke testnet untuk script testnet:* (RPC dari SEPOLIA_RPC_URL, kosong = RPC publik).
 * Menolak jaringan selain Sepolia supaya kunci demo tidak pernah dipakai di mainnet.
 * TESTNET_UJI_LOKAL=1 mengizinkan chain Hardhat lokal (1337/31337), hanya untuk menguji script ini.
 * URL tidak pernah dicetak utuh karena bisa berisi API key; yang ditampilkan hanya host-nya.
 */
export async function sambungTestnet() {
  const { createPublicClient, createWalletClient, defineChain, http } = await import('viem');
  const { sepolia } = await import('viem/chains');
  const url = process.env.SEPOLIA_RPC_URL || RPC_SEPOLIA_PUBLIK;
  const transport = http(url, { retryCount: 2, timeout: 20_000 });
  const publik = createPublicClient({ transport, pollingInterval: 2_000 });
  const chainId = await publik.getChainId();
  const lokal = (chainId === 1337 || chainId === 31337) && process.env.TESTNET_UJI_LOKAL === '1';
  if (chainId !== sepolia.id && !lokal) throw new Error(`RPC ${new URL(url).host} bukan Sepolia (chainId ${chainId}). Periksa SEPOLIA_RPC_URL di .env.`);
  const chain = lokal
    ? defineChain({ id: chainId, name: 'lokal', nativeCurrency: sepolia.nativeCurrency, rpcUrls: { default: { http: [url] } } })
    : sepolia;
  if (lokal) publik.chain = chain;
  return {
    publik, dompet: createWalletClient({ chain, transport }), chain, chainId,
    host: new URL(url).host, publikRpc: !process.env.SEPOLIA_RPC_URL,
    etherscan: (alamat) => (lokal ? '' : `https://sepolia.etherscan.io/address/${alamat}`),
  };
}
