// Membaca event kontrak tanpa fromBlock: 0 (client/mbgchain.js → _event): mulai dari blok deploy, per potongan
// rentang, dibagi dua otomatis kalau RPC menolak rentang besar, dan di-cache supaya halaman tidak mengulang query besar.
import assert from 'node:assert/strict';
import { network } from 'hardhat';
import { createPublicClient, createWalletClient, custom, encodeDeployData, getAddress } from 'viem';
import { kompilasi } from '../scripts/compile.js';
import { MBGChainClient, argumenDeploy } from '../client/mbgchain.js';
import { PETUGAS_DEMO } from '../client/skenario-demo.js';
import { isiDataTestnet } from '../client/skenario-testnet.js';

describe('Event per potongan blok (pengganti fromBlock: 0)', function () {
  let provider, artefak, alamat, blokDeploy;
  const getLogs = [];

  /** RPC palsu seperti RPC publik Sepolia: eth_getLogs ditolak kalau rentangnya lebih dari `maks` blok. */
  const rpcRewel = (maks) => ({
    async request({ method, params }) {
      if (method === 'eth_getLogs') {
        const { fromBlock, toBlock } = params[0];
        const rentang = Number(BigInt(toBlock) - BigInt(fromBlock)) + 1;
        getLogs.push({ dari: Number(BigInt(fromBlock)), rentang });
        if (rentang > maks) throw Object.assign(new Error(`block range is too large (max ${maks})`), { code: -32005 });
      }
      return provider.request({ method, params });
    },
  });

  before(async function () {
    artefak = kompilasi();
    ({ provider } = await network.connect('uji'));
    const transport = custom(provider, { retryCount: 0 });
    const publik = createPublicClient({ transport, pollingInterval: 50 });
    const dompet = createWalletClient({ transport });
    const node = (await dompet.getAddresses()).map((a) => getAddress(a));
    // Blok kosong dulu, supaya "dari blok 0" dan "dari blok deploy" berbeda.
    for (let i = 0; i < 30; i++) await provider.request({ method: 'evm_mine', params: [] });
    const args = argumenDeploy({ batasKonsumsi: 20 * 60, ambangPeringatan: 5 * 60 });
    const gas = await publik.estimateGas({ account: node[0], data: encodeDeployData({ abi: artefak.abi, bytecode: artefak.bytecode, args }) });
    const hash = await dompet.deployContract({ abi: artefak.abi, bytecode: artefak.bytecode, args, account: node[0], gas: (gas * 12n) / 10n, chain: null });
    const r = await publik.waitForTransactionReceipt({ hash });
    alamat = r.contractAddress;
    blokDeploy = Number(r.blockNumber);
    const akun = { admin: node[0], petugas: Object.fromEntries(PETUGAS_DEMO.map((p, i) => [p.id, node[i + 1]])) };
    await isiDataTestnet({ publik, dompet, alamat, abi: artefak.abi, akun });
  });

  it('hasilnya sama dengan membaca langsung, walau RPC menolak rentang > 4 blok', async function () {
    const acuan = MBGChainClient.hubungkan(provider, { address: alamat, abi: artefak.abi });
    const rewel = MBGChainClient.hubungkan(rpcRewel(4), { address: alamat, abi: artefak.abi, blockNumber: blokDeploy, potonganLog: 64 });
    getLogs.length = 0;
    const [a, b] = await Promise.all([acuan.daftarBatch({ sekolahId: 3 }), rewel.daftarBatch({ sekolahId: 3 })]);
    assert.deepEqual(b.map((x) => x.kode), a.map((x) => x.kode));
    assert.equal(b.length, 5);
    assert.equal((await rewel.daftarPetugas()).length, 7);
    assert.ok(getLogs.some((g) => g.rentang > 4), 'potongan besar sempat dicoba');
    assert.ok(getLogs.filter((g) => g.rentang <= 4).length > 1, 'lalu dibagi dua sampai diterima');
    assert.ok(getLogs.every((g) => g.dari >= blokDeploy), 'tidak pernah membaca sebelum blok deploy');
  });

  it('cache: pemanggilan berikutnya hanya mengambil blok baru', async function () {
    const klien = MBGChainClient.hubungkan(rpcRewel(10_000), { address: alamat, abi: artefak.abi, blockNumber: blokDeploy });
    getLogs.length = 0;
    await klien.daftarBatch();
    assert.equal(getLogs.length, 1);
    getLogs.length = 0;
    await klien.daftarBatch();
    assert.equal(getLogs.length, 0, 'tidak ada blok baru, tidak ada query');

    // Batch baru dari "perangkat lain" tetap terlihat setelah blok baru.
    const lain = MBGChainClient.hubungkan(provider, { address: alamat, abi: artefak.abi });
    await lain.masuk((await lain.daftarPetugas()).find((p) => p.jenis === 1).akun);
    await lain.daftarkanBatch(3, 'Nasi, sayur lodeh, telur, pisang', 80);
    const sesudah = await klien.daftarBatch({ sekolahId: 3 });
    assert.equal(sesudah.length, 6);
    assert.equal(getLogs.length, 1);
    assert.ok(getLogs[0].dari > blokDeploy, 'hanya rentang baru yang dibaca');
  });

  it('jejak audit memakai cache yang sama dan tetap lengkap', async function () {
    const klien = MBGChainClient.hubungkan(rpcRewel(3), { address: alamat, abi: artefak.abi, blockNumber: blokDeploy, potonganLog: 16 });
    const jejak = await klien.jejakAudit(1); // B-0001: daftar, masak, ambil, terima, sajikan, insiden
    assert.deepEqual(jejak.map((j) => j.event), ['BatchDidaftarkan', 'BatchSelesaiMasak', 'BatchDiambil', 'BatchDiterima', 'BatchDisajikan', 'InsidenDilaporkan']);
  });
});
