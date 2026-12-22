// Mode demo browser (build GitHub Pages): blockchain Ganache berjalan di browser pengunjung, tanpa server.
// Saat halaman dibuka: chain baru dibuat, MBGChain di-deploy dengan viem, lalu data demo yang sama dengan
// `npm run seed` diisi. Data hanya ada di tab ini dan kembali ke awal saat halaman dimuat ulang.
// Ganache dipakai di sini karena Hardhat dan Anvil tidak bisa berjalan di browser; chain lokal & test memakai Hardhat.
import { createPublicClient, createWalletClient, custom, encodeDeployData } from 'viem';
import ganacheUrl from 'ganache/dist/web/ganache.min.js?url';
import artefak from '@artefak';
import { isiDataDemo } from '@skenario';
import { argumenDeploy } from '@client';
import { buatLayananBukti, penyimpananMemori } from '@bukti';

let siap = null; // satu chain per tab, walau mulai() dipanggil lagi (Coba lagi / StrictMode)

function muatGanache() {
  if (window.Ganache) return Promise.resolve(window.Ganache);
  return new Promise((selesai, gagal) => {
    const s = document.createElement('script');
    s.src = ganacheUrl;
    s.async = true;
    s.onload = () => (window.Ganache ? selesai(window.Ganache) : gagal(new Error('Ganache tidak termuat.')));
    s.onerror = () => gagal(new Error('Berkas blockchain demo gagal diunduh. Periksa koneksi internet lalu muat ulang.'));
    document.head.appendChild(s);
  });
}

async function siapkan(kabar) {
  kabar('Mengunduh blockchain demo (Ganache)…');
  const Ganache = await muatGanache();
  // Sama dengan scripts/chain.js: akun deterministik, chainId 1337, jam mulai 5 jam sebelum sekarang.
  const provider = Ganache.provider({
    wallet: { deterministic: true, totalAccounts: 10, defaultBalance: 1000 },
    chain: { chainId: 1337, networkId: 1337, time: new Date(Date.now() - 5 * 60 * 60 * 1000) },
    logging: { quiet: true },
  });
  const transport = custom(provider, { retryCount: 0 });
  const publik = createPublicClient({ transport, pollingInterval: 100 });
  const dompet = createWalletClient({ transport });
  const [admin] = await dompet.getAddresses();

  kabar('Men-deploy smart contract MBGChain…');
  // Gas wajib diisi: tanpa itu Ganache memakai batas bawaan 90.000 (terlalu kecil untuk deploy).
  // Demo Pages memakai aturan BGN asli (4 jam): jamnya bisa dimajukan, jadi tidak perlu batas pendek.
  const args = argumenDeploy();
  const gas = await publik.estimateGas({ account: admin, data: encodeDeployData({ abi: artefak.abi, bytecode: artefak.bytecode, args }) });
  const hash = await dompet.deployContract({ abi: artefak.abi, bytecode: artefak.bytecode, args, account: admin, gas: (gas * 12n) / 10n, chain: null });
  const { contractAddress: address } = await publik.waitForTransactionReceipt({ hash });

  kabar('Mengisi data demo (organisasi, petugas, 6 batch)…');
  // Foto bukti di mode ini disimpan di memori tab (ikut hilang saat dimuat ulang, sama seperti chain-nya).
  const layananBukti = buatLayananBukti({ penyimpanan: penyimpananMemori(), kontrak: address, chainId: 1337 });
  const unggahFoto = async ({ batch, tahap, akun }) => {
    const r = await fetch(`${import.meta.env.BASE_URL}contoh-foto/${tahap}.jpg`);
    if (!r.ok) throw new Error(`Foto contoh ${tahap} gagal diunduh.`);
    return (await layananBukti.unggah({ bytes: new Uint8Array(await r.arrayBuffer()), batch, tahap, akun })).hash;
  };
  const { akunDemo } = await isiDataDemo(provider, address, artefak.abi, { unggahFoto });

  // Seperti scripts/chain.js: blok kosong tiap 5 detik agar jam chain terus berjalan.
  setInterval(() => provider.request({ method: 'evm_mine', params: [] }).catch(() => {}), 5000);

  const kontrak = { jaringan: 'demo browser', chainId: 1337, address, blockNumber: 1, abi: artefak.abi };
  return { provider, kontrak, akunDemo, layananBukti };
}

export function siapkanChainBrowser(kabar = () => {}) {
  if (!siap) siap = siapkan(kabar).catch((e) => { siap = null; throw e; });
  return siap;
}
