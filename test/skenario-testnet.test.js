// Skenario seed testnet Sepolia (client/skenario-testnet.js), diuji di Hardhat in-process:
// hasil akhirnya sesuai rencana, dan seed yang terputus bisa dilanjutkan tanpa transaksi dobel.
import assert from 'node:assert/strict';
import { network } from 'hardhat';
import { createPublicClient, createWalletClient, custom, encodeDeployData, getAddress } from 'viem';
import { kompilasi } from '../scripts/compile.js';
import { argumenDeploy } from '../client/mbgchain.js';
import { PETUGAS_DEMO } from '../client/skenario-demo.js';
import { RENCANA_BATCH, isiDataTestnet } from '../client/skenario-testnet.js';

describe('Skenario seed testnet (bisa dilanjutkan)', function () {
  let publik, dompet, artefak, akun;

  async function pasang() {
    const args = argumenDeploy({ batasKonsumsi: 20 * 60, ambangPeringatan: 5 * 60 });
    const data = encodeDeployData({ abi: artefak.abi, bytecode: artefak.bytecode, args });
    const gas = await publik.estimateGas({ account: akun.admin, data });
    const hash = await dompet.deployContract({ abi: artefak.abi, bytecode: artefak.bytecode, args, account: akun.admin, gas: (gas * 12n) / 10n, chain: null });
    return (await publik.waitForTransactionReceipt({ hash })).contractAddress;
  }
  const isi = (alamat, kabar) => isiDataTestnet({ publik, dompet, alamat, abi: artefak.abi, akun, kabar });

  before(async function () {
    artefak = kompilasi();
    const { provider } = await network.connect('uji');
    const transport = custom(provider, { retryCount: 0 });
    publik = createPublicClient({ transport, pollingInterval: 50 });
    dompet = createWalletClient({ transport });
    const node = (await dompet.getAddresses()).map((a) => getAddress(a));
    akun = { admin: node[0], petugas: Object.fromEntries(PETUGAS_DEMO.map((p, i) => [p.id, node[i + 1]])) };
  });

  it('mengisi 6 organisasi, 7 petugas, dan 7 batch dengan status sesuai rencana', async function () {
    const alamat = await pasang();
    const hasil = await isi(alamat);
    const baca = (fn, ...args) => publik.readContract({ address: alamat, abi: artefak.abi, functionName: fn, args });
    assert.equal(hasil.terkirim, 36);
    assert.equal(await baca('jumlahOrganisasi'), 6);
    assert.equal(await baca('jumlahBatch'), BigInt(RENCANA_BATCH.length));
    for (const [i, r] of RENCANA_BATCH.entries()) {
      const b = await baca('lihatBatch', BigInt(i + 1));
      assert.equal(b.status, r.sampai, `status B-000${i + 1}`);
      assert.equal(b.jumlahInsiden, (r.insiden || []).length, `insiden B-000${i + 1}`);
    }
    assert.equal(hasil.akunDemo.petugas.length, 7);
    assert.ok(!JSON.stringify(hasil.akunDemo).match(/key|kunci":/i), 'akun demo tidak memuat kunci');

    const lagi = await isi(alamat);
    assert.equal(lagi.terkirim, 0, 'seed kedua tidak mengirim apa pun');
  });

  it('melanjutkan seed yang terputus di tengah tanpa mengulang transaksi', async function () {
    const alamat = await pasang();
    let n = 0;
    await assert.rejects(isi(alamat, () => { if (++n > 20) throw new Error('koneksi putus'); }), /koneksi putus/);
    const lanjut = await isi(alamat);
    assert.equal(lanjut.terkirim, 36 - 20);
    assert.equal(await publik.readContract({ address: alamat, abi: artefak.abi, functionName: 'jumlahBatch' }), 7n);
  });

  it('mode coba hanya menyusun rencana, tidak mengirim transaksi', async function () {
    const alamat = await pasang();
    const blokAwal = await publik.getBlockNumber();
    const { rencana } = await isiDataTestnet({ publik, dompet, alamat, abi: artefak.abi, akun, coba: true });
    assert.equal(rencana.length, 36);
    assert.equal(await publik.getBlockNumber(), blokAwal, 'tidak ada blok baru');
    assert.equal(await publik.readContract({ address: alamat, abi: artefak.abi, functionName: 'jumlahOrganisasi' }), 0);
    assert.deepEqual(Object.keys(rencana[0]).sort(), ['alamat', 'fungsi', 'idAkun', 'ket']);

    // Setelah seed terputus, coba hanya menampilkan sisa transaksinya.
    let n = 0;
    await assert.rejects(isi(alamat, () => { if (++n > 10) throw new Error('putus'); }), /putus/);
    const sisa = await isiDataTestnet({ publik, dompet, alamat, abi: artefak.abi, akun, coba: true });
    assert.equal(sisa.rencana.length, 36 - 10);
  });

  it('berhenti kalau kontrak sudah berisi batch yang bukan dari seed', async function () {
    const alamat = await pasang();
    let n = 0;
    // Putus tepat setelah 6 organisasi + 7 petugas terdaftar, lalu seorang penguji membuat batch sendiri.
    await assert.rejects(isi(alamat, () => { if (++n > 13) throw new Error('putus'); }), /putus/);
    const hash = await dompet.writeContract({
      address: alamat, abi: artefak.abi, functionName: 'daftarkanBatch', args: [3, 'Menu buatan penguji', 50],
      account: akun.petugas['SPPG-CB-007'], chain: null,
    });
    await publik.waitForTransactionReceipt({ hash });
    await assert.rejects(isi(alamat), /tidak sesuai rencana seed/);
  });
});
