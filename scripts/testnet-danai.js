// Bagikan Sepolia ETH dari deployer ke 7 akun petugas demo sampai mencapai targetnya.
//   npm run testnet:danai             kirim
//   npm run testnet:danai -- --coba   hanya tampilkan rencana, tidak mengirim
//   npm run testnet:danai -- --target 0.15   naikkan target tiap akun petugas jadi minimal 0.15 ETH
//
// Aman dijalankan berulang (idempoten): akun yang saldonya masih ≥ setengah target dilewati, dan akun yang
// kurang hanya ditambah selisihnya. Deployer selalu menyisakan saldo untuk deploy + seed miliknya sendiri.
import { fileURLToPath } from 'node:url';
import { parseEther } from 'viem';
import { akunTestnet, muatEnv, sambungTestnet } from './util.js';
import { bacaSaldo, cetakTabel, eth } from './testnet-saldo.js';

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  muatEnv();
  const coba = process.argv.includes('--coba');
  const t = await sambungTestnet();
  const akun = await akunTestnet();
  const hasil = await bacaSaldo(t, akun);
  const iTarget = process.argv.indexOf('--target');
  if (iTarget > 0) {
    const minimal = parseEther(process.argv[iTarget + 1] || '');
    if (minimal <= 0n) { console.error('✗ --target butuh jumlah ETH, mis. --target 0.15'); process.exit(1); }
    hasil.daftar = hasil.daftar.map((d, i) => (i && d.target < minimal ? { ...d, target: minimal } : d));
  }
  const [deployer, ...petugas] = hasil.daftar;

  // 1. Siapa yang perlu ditambah, dan berapa.
  let kiriman = petugas
    .filter((d) => d.saldo < d.target / 2n)
    .map((d) => ({ ...d, jumlah: d.target - d.saldo }));
  if (!kiriman.length) {
    cetakTabel(hasil, t);
    console.log('\n✔ Semua akun petugas sudah cukup. Tidak ada yang dikirim.');
    process.exit(0);
  }

  // 2. Gas transfer ditanyakan ke jaringan, jangan angka tetap 21.000: dengan aturan gas Sepolia terbaru, mengirim ETH
  //    ke akun yang belum pernah dipakai butuh ±207.000 gas (membuat akun baru), ke akun lama hanya ±12.000.
  for (const k of kiriman) {
    const est = await t.publik.estimateGas({ account: deployer.akun.address, to: k.akun.address, value: k.jumlah });
    k.gas = (est * 12n) / 10n;
  }
  // Deployer menyisakan targetnya sendiri + biaya transfer. Kalau saldo kurang, kiriman dikecilkan merata.
  const biayaTransfer = kiriman.reduce((s, k) => s + k.gas, 0n) * hasil.perkiraan.harga * 2n;
  const tersedia = deployer.saldo - deployer.target - biayaTransfer;
  const butuh = kiriman.reduce((s, k) => s + k.jumlah, 0n);
  if (tersedia <= 0n) {
    cetakTabel(hasil, t);
    console.error(`\n✗ Saldo deployer ${eth(deployer.saldo)} ETH belum cukup untuk dibagi (harus menyisakan ${eth(deployer.target)} ETH untuk deploy + seed).`);
    console.error('  Isi lagi dari faucet ke alamat deployer, lalu jalankan ulang perintah ini.');
    process.exit(1);
  }
  if (tersedia < butuh) {
    console.log(`⚠ Saldo deployer hanya cukup untuk ${(Number((tersedia * 1000n) / butuh) / 10).toFixed(1)}% kebutuhan. Kiriman dikecilkan merata.`);
    kiriman = kiriman.map((k) => ({ ...k, jumlah: (k.jumlah * tersedia) / butuh })); // gas transfer tidak bergantung pada jumlah
  }

  console.log(`${coba ? 'Rencana' : 'Mengirim'} dari deployer ${deployer.akun.address} (saldo ${eth(deployer.saldo)} ETH):`);
  for (const k of kiriman) console.log(`  → ${k.id.padEnd(13)} ${k.nama.padEnd(9)} +${eth(k.jumlah)} ETH  (${k.akun.address})`);
  if (coba) process.exit(0);

  // 3. Kirim semua dengan nonce berurutan (tidak menunggu satu per satu), lalu tunggu semuanya tercatat.
  let nonce = await t.publik.getTransactionCount({ address: deployer.akun.address, blockTag: 'pending' });
  const terkirim = [];
  for (const k of kiriman) {
    const hash = await t.dompet.sendTransaction({ account: akun.admin, to: k.akun.address, value: k.jumlah, gas: k.gas, nonce: nonce++ });
    terkirim.push({ ...k, hash });
    console.log(`  tx ${k.id}: ${hash}`);
  }
  console.log(`Menunggu ${terkirim.length} transaksi tercatat (Sepolia ±12 detik per blok)…`);
  const receipt = await Promise.all(terkirim.map((k) => t.publik.waitForTransactionReceipt({ hash: k.hash, timeout: 180_000 })));
  const gagal = receipt.filter((r) => r.status !== 'success');
  if (gagal.length) {
    for (const r of gagal) console.error(`  gagal: ${r.transactionHash} (gas terpakai ${r.gasUsed})`);
    console.error(`✗ ${gagal.length} transaksi gagal. Jalankan ulang perintah ini; akun yang sudah terisi akan dilewati.`);
    process.exit(1);
  }
  console.log(`✔ ${receipt.length} akun terisi.\n`);
  cetakTabel(await bacaSaldo(t, akun), t);
  process.exit(0);
}
