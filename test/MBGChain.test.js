// Unit test MBGChain di blockchain Hardhat (in-process, jaringan "uji" di hardhat.config.js) memakai viem.
// Jalankan: npm test
import assert from 'node:assert/strict';
import { network } from 'hardhat';
import {
  BaseError, ContractFunctionRevertedError, createPublicClient, createWalletClient, custom, decodeErrorResult, encodeDeployData, getAddress, parseEventLogs,
} from 'viem';
import { kompilasi } from '../scripts/compile.js';
import { HASH_KOSONG, MBGChainClient, KesalahanMBG, WAKTU_BAWAAN, argumenDeploy, terjemahkanError } from '../client/mbgchain.js';

const JENIS = { SPPG: 1, Mitra: 2, Sekolah: 3, Puskesmas: 4 };
const STATUS = { Terdaftar: 0, SelesaiMasak: 1, DalamPerjalanan: 2, Diterima: 3, Disajikan: 4, Ditolak: 5 };
const KELAYAKAN = { BelumDimasak: 0, Aman: 1, MendekatiBatas: 2, Kedaluwarsa: 3 };
const ALASAN = { TidakAda: 0, LewatBatasWaktu: 1, KondisiTidakLayak: 2, Lainnya: 3 };
const ORG = { dapur: 1, mitra: 2, sekolah: 3, sekolahLain: 4, puskesmas: 5, dapurLain: 6 };
const MENU = 'Nasi, ayam teriyaki, tumis buncis, pisang';
// SHA-256 foto bukti (fotonya sendiri disimpan di database, bukan di chain)
const FOTO = `0x${'ab'.repeat(32)}`;
const TANPA_FOTO = HASH_KOSONG;

describe('MBGChain', function () {
  let provider, publik, dompet, artefak, alamat, A;
  const gasPerFungsi = {};

  // ---------------------------------------------------------------- helper
  const panggilan = (dari, fungsi, args) => ({ address: alamat, abi: artefak.abi, functionName: fungsi, args, account: dari });
  /** Kirim transaksi; hasil: { receipt, events: { NamaEvent: args } }. */
  async function tx(dari, fungsi, ...args) {
    const p = panggilan(dari, fungsi, args);
    const gas = await publik.estimateContractGas(p);
    const hash = await dompet.writeContract({ ...p, gas: (gas * 12n) / 10n, chain: null });
    const receipt = await publik.waitForTransactionReceipt({ hash });
    (gasPerFungsi[fungsi] ||= []).push(Number(receipt.gasUsed));
    return { receipt, events: Object.fromEntries(parseEventLogs({ abi: artefak.abi, logs: receipt.logs }).map((l) => [l.eventName, l.args])) };
  }
  /** Nama custom error dari penolakan kontrak (viem). */
  const namaError = (e) => (e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError)?.data?.errorName : undefined);
  /** Simulasi transaksi (eth_call) dan pastikan kontrak menolak dengan custom error tertentu. */
  async function ditolak(dari, fungsi, args, nama) {
    await assert.rejects(publik.simulateContract(panggilan(dari, fungsi, args)), (e) => {
      assert.equal(namaError(e), nama);
      return true;
    });
  }
  /** Baca fungsi view; keluaran ganda dijadikan objek bernama (seperti struct). */
  async function baca(fungsi, ...args) {
    const hasil = await publik.readContract({ address: alamat, abi: artefak.abi, functionName: fungsi, args });
    const keluaran = artefak.abi.find((x) => x.type === 'function' && x.name === fungsi).outputs;
    return keluaran.length > 1 ? Object.fromEntries(keluaran.map((o, i) => [o.name, hasil[i]])) : hasil;
  }
  /** Deploy MBGChain dengan aturan waktu tertentu (detik); hasil: alamat kontrak. */
  async function pasangKontrak(waktu) {
    const args = argumenDeploy(waktu);
    const gas = await publik.estimateGas({ account: A.admin, data: encodeDeployData({ abi: artefak.abi, bytecode: artefak.bytecode, args }) });
    const hash = await dompet.deployContract({ abi: artefak.abi, bytecode: artefak.bytecode, args, account: A.admin, gas: (gas * 12n) / 10n, chain: null });
    const receipt = await publik.waitForTransactionReceipt({ hash });
    (gasPerFungsi['(deploy)'] ||= []).push(Number(receipt.gasUsed));
    return receipt.contractAddress;
  }
  async function majukan(menit) {
    await provider.request({ method: 'evm_increaseTime', params: [Math.round(menit * 60)] });
    await provider.request({ method: 'evm_mine', params: [] });
  }
  async function batchBaru(porsi = 120, sekolahId = ORG.sekolah) {
    const r = await tx(A.dapur, 'daftarkanBatch', sekolahId, MENU, porsi);
    return Number(r.events.BatchDidaftarkan.id);
  }
  /** Batch yang sudah dimasak, diambil kurir, dan diterima sekolah. */
  async function batchDiSekolah(porsi = 120) {
    const id = await batchBaru(porsi);
    await tx(A.dapur, 'catatSelesaiMasak', id, FOTO);
    await tx(A.kurir, 'ambilBatch', id);
    await tx(A.pic, 'terimaBatch', id, porsi, TANPA_FOTO);
    return id;
  }

  before(async function () {
    artefak = kompilasi();
    ({ provider } = await network.connect('uji'));
    const transport = custom(provider, { retryCount: 0 }); // penolakan kontrak tidak perlu diulang
    publik = createPublicClient({ transport, pollingInterval: 50 });
    dompet = createWalletClient({ transport });
    const akun = (await dompet.getAddresses()).map((x) => getAddress(x));
    A = { admin: akun[0], dapur: akun[1], kurir: akun[2], pic: akun[3], picLain: akun[4], puskesmas: akun[5], dapurLain: akun[6], sementara: akun[7], orangLuar: akun[9] };

    alamat = await pasangKontrak(WAKTU_BAWAAN);

    await tx(A.admin, 'daftarkanOrganisasi', JENIS.SPPG, 'SPPG Cakung Barat');
    await tx(A.admin, 'daftarkanOrganisasi', JENIS.Mitra, 'Mitra Logistik Cakung');
    await tx(A.admin, 'daftarkanOrganisasi', JENIS.Sekolah, 'SDN Rawa Indah 03');
    await tx(A.admin, 'daftarkanOrganisasi', JENIS.Sekolah, 'SDN Rawa Indah 05');
    await tx(A.admin, 'daftarkanOrganisasi', JENIS.Puskesmas, 'Puskesmas Cakung');
    await tx(A.admin, 'daftarkanOrganisasi', JENIS.SPPG, 'SPPG Pulo Gebang');
    await tx(A.admin, 'daftarkanPetugas', A.dapur, ORG.dapur, 'Rina');
    await tx(A.admin, 'daftarkanPetugas', A.kurir, ORG.mitra, 'Budi');
    await tx(A.admin, 'daftarkanPetugas', A.pic, ORG.sekolah, 'Sinta');
    await tx(A.admin, 'daftarkanPetugas', A.picLain, ORG.sekolahLain, 'Dimas');
    await tx(A.admin, 'daftarkanPetugas', A.puskesmas, ORG.puskesmas, 'Andi');
    await tx(A.admin, 'daftarkanPetugas', A.dapurLain, ORG.dapurLain, 'Yusuf');
  });

  after(function () {
    const baris = Object.entries(gasPerFungsi).map(([f, g]) => ({
      fungsi: f, transaksi: g.length, 'gas rata-rata': Math.round(g.reduce((a, b) => a + b, 0) / g.length),
    }));
    console.log('\n  Pemakaian gas per fungsi (Hardhat, hardfork shanghai, solc 0.8.30, optimizer 200):');
    console.table(baris);
  });

  // ================================================================ 1
  describe('Pendaftaran peserta jaringan (admin BGN)', function () {
    it('akun yang men-deploy kontrak menjadi admin', async function () {
      assert.equal(await baca('admin'), A.admin);
    });

    it('selain admin tidak bisa mendaftarkan organisasi atau petugas', async function () {
      await ditolak(A.dapur, 'daftarkanOrganisasi', [JENIS.Sekolah, 'Sekolah Palsu'], 'BukanAdmin');
      await ditolak(A.pic, 'daftarkanPetugas', [A.orangLuar, ORG.sekolah, 'Penyusup'], 'BukanAdmin');
    });

    it('organisasi dan petugas harus valid', async function () {
      await ditolak(A.admin, 'daftarkanOrganisasi', [0, 'Tanpa jenis'], 'OrganisasiTidakValid');
      await ditolak(A.admin, 'daftarkanPetugas', [A.orangLuar, 99, 'Tanpa organisasi'], 'OrganisasiTidakValid');
    });

    it('petugas yang dinonaktifkan tidak bisa mencatat lagi', async function () {
      await tx(A.admin, 'daftarkanPetugas', A.sementara, ORG.dapur, 'Petugas Sementara');
      await tx(A.admin, 'nonaktifkanPetugas', A.sementara);
      await ditolak(A.sementara, 'daftarkanBatch', [ORG.sekolah, MENU, 100], 'BukanPetugas');
    });
  });

  // ================================================================ 2
  describe('Alur batch dari dapur sampai disajikan', function () {
    it('mencatat setiap titik serah terima beserta pelaku dan waktunya', async function () {
      const id = await batchBaru(120);
      await tx(A.dapur, 'catatSelesaiMasak', id, FOTO);
      await majukan(30);
      await tx(A.kurir, 'ambilBatch', id);
      await majukan(55);
      await tx(A.pic, 'terimaBatch', id, 120, TANPA_FOTO);
      await majukan(20);
      const r = await tx(A.pic, 'catatPenyajian', id, 118);

      const b = await baca('lihatBatch', id);
      assert.equal(Number(b.status), STATUS.Disajikan);
      assert.equal(b.menu, MENU);
      assert.deepEqual([b.petugasDapur, b.kurir, b.penerima, b.pencatat], [A.dapur, A.kurir, A.pic, A.pic]);
      assert.deepEqual([Number(b.porsi), Number(b.porsiDiterima), Number(b.porsiSelesai)], [120, 120, 118]);
      const w = [b.waktuDaftar, b.waktuMasak, b.waktuDiambil, b.waktuDiterima, b.waktuSelesai].map(Number);
      assert.ok(w.every((x, i) => i === 0 || x >= w[i - 1]), 'waktu tiap tahap berurutan');
      assert.ok(w[4] - w[1] >= 105 * 60, 'jarak masak sampai disajikan tercatat');
      assert.equal(Number(r.events.BatchDisajikan.porsiDisajikan), 118);
    });

    it('urutan status tidak bisa dilompati', async function () {
      const id = await batchBaru();
      await ditolak(A.kurir, 'ambilBatch', [id], 'StatusTidakSesuai');             // belum dimasak
      await tx(A.dapur, 'catatSelesaiMasak', id, FOTO);
      await ditolak(A.pic, 'terimaBatch', [id, 120, TANPA_FOTO], 'StatusTidakSesuai');        // belum diambil kurir
      await ditolak(A.dapur, 'catatSelesaiMasak', [id, FOTO], 'StatusTidakSesuai');     // tidak bisa dicatat dua kali
      await tx(A.kurir, 'ambilBatch', id);
      await ditolak(A.pic, 'catatPenyajian', [id, 100], 'StatusTidakSesuai');    // belum diterima
    });

    it('hanya peran yang tepat yang bisa mencatat tiap tahap', async function () {
      const id = await batchBaru();
      await ditolak(A.kurir, 'daftarkanBatch', [ORG.sekolah, MENU, 100], 'BukanPetugas');
      await ditolak(A.pic, 'catatSelesaiMasak', [id, FOTO], 'BukanPetugas');
      await tx(A.dapur, 'catatSelesaiMasak', id, FOTO);
      await ditolak(A.pic, 'ambilBatch', [id], 'BukanPetugas');
      await ditolak(A.orangLuar, 'ambilBatch', [id], 'BukanPetugas');
      await tx(A.kurir, 'ambilBatch', id);
      await ditolak(A.dapur, 'terimaBatch', [id, 120, TANPA_FOTO], 'BukanPetugas');
    });

    it('dapur atau sekolah lain tidak bisa mencatat batch yang bukan miliknya', async function () {
      const id = await batchBaru();
      await ditolak(A.dapurLain, 'catatSelesaiMasak', [id, FOTO], 'BatchOrganisasiLain');
      await tx(A.dapur, 'catatSelesaiMasak', id, FOTO);
      await tx(A.kurir, 'ambilBatch', id);
      await ditolak(A.picLain, 'terimaBatch', [id, 120, TANPA_FOTO], 'BatchOrganisasiLain');
    });

    it('jumlah porsi divalidasi di setiap tahap', async function () {
      await ditolak(A.dapur, 'daftarkanBatch', [ORG.sekolah, MENU, 0], 'PorsiTidakValid');
      await ditolak(A.dapur, 'daftarkanBatch', [ORG.puskesmas, MENU, 50], 'OrganisasiTidakValid'); // tujuan harus sekolah
      const id = await batchBaru(100);
      await tx(A.dapur, 'catatSelesaiMasak', id, FOTO);
      await tx(A.kurir, 'ambilBatch', id);
      await ditolak(A.pic, 'terimaBatch', [id, 101, TANPA_FOTO], 'PorsiTidakValid');
      await tx(A.pic, 'terimaBatch', id, 96, TANPA_FOTO);
      await ditolak(A.pic, 'catatPenyajian', [id, 97], 'PorsiTidakValid');
      await ditolak(A.pic, 'catatPenyajian', [id, 0], 'PorsiTidakValid');
    });
  });

  // ================================================================ 3
  describe('Aturan batas konsumsi 4 jam', function () {
    it('status kelayakan berubah Aman → Mendekati batas → Kedaluwarsa', async function () {
      const id = await batchBaru();
      let k = await baca('cekKelayakan', id);
      assert.equal(Number(k.status), KELAYAKAN.BelumDimasak);
      const r = await tx(A.dapur, 'catatSelesaiMasak', id, FOTO);
      const batas = Number(r.events.BatchSelesaiMasak.batasKonsumsi);

      await majukan(170);                                    // 2 jam 50 menit
      k = await baca('cekKelayakan', id);
      assert.equal(Number(k.status), KELAYAKAN.Aman);
      assert.equal(Number(k.batasKonsumsi), batas);
      await majukan(20);                                     // 3 jam 10 menit -> sisa < 60 menit
      k = await baca('cekKelayakan', id);
      assert.equal(Number(k.status), KELAYAKAN.MendekatiBatas);
      assert.ok(Number(k.sisaDetik) <= 50 * 60 + 5);
      await majukan(55);                                     // 4 jam 5 menit
      k = await baca('cekKelayakan', id);
      assert.equal(Number(k.status), KELAYAKAN.Kedaluwarsa);
      assert.equal(Number(k.sisaDetik), 0);
    });

    it('penyajian sebelum batas diterima kontrak', async function () {
      const id = await batchDiSekolah();
      await majukan(230);                                    // 3 jam 50 menit sejak masak
      await tx(A.pic, 'catatPenyajian', id, 120);
      assert.equal(Number((await baca('lihatBatch', id)).status), STATUS.Disajikan);
    });

    it('penyajian setelah batas ditolak kontrak (BatasWaktuTerlewati)', async function () {
      const id = await batchDiSekolah();
      await majukan(241);                                    // 4 jam 1 menit
      await ditolak(A.pic, 'catatPenyajian', [id, 120], 'BatasWaktuTerlewati');
      assert.equal(Number((await baca('lihatBatch', id)).status), STATUS.Diterima, 'status tidak berubah');
    });

    it('alasan "lewat batas" hanya sah setelah batch benar-benar kedaluwarsa', async function () {
      const id = await batchDiSekolah();
      await ditolak(A.pic, 'tolakBatch', [id, ALASAN.LewatBatasWaktu, 120, '', FOTO], 'BelumKedaluwarsa');
      await majukan(245);
      const r = await tx(A.pic, 'tolakBatch', id, ALASAN.LewatBatasWaktu, 120, 'Tiba 10.20, lewat batas', FOTO);
      const b = await baca('lihatBatch', id);
      assert.equal(Number(b.status), STATUS.Ditolak);
      assert.equal(Number(b.alasanTolak), ALASAN.LewatBatasWaktu);
      assert.equal(r.events.BatchDitolak.catatan, 'Tiba 10.20, lewat batas');
    });

    it('penolakan karena kondisi bisa kapan saja, tetapi alasan wajib diisi', async function () {
      const id = await batchDiSekolah();
      await ditolak(A.pic, 'tolakBatch', [id, ALASAN.TidakAda, 120, '', FOTO], 'AlasanTidakValid');
      await tx(A.pic, 'tolakBatch', id, ALASAN.KondisiTidakLayak, 40, 'Sayur basi', FOTO);
      assert.equal(Number((await baca('lihatBatch', id)).porsiSelesai), 40);
    });

    it('batch yang sudah disajikan atau ditolak tidak bisa dicatat ulang', async function () {
      const id = await batchDiSekolah();
      await tx(A.pic, 'catatPenyajian', id, 120);
      await ditolak(A.pic, 'catatPenyajian', [id, 120], 'StatusTidakSesuai');
      await ditolak(A.pic, 'tolakBatch', [id, ALASAN.Lainnya, 120, '', FOTO], 'StatusTidakSesuai');
    });
  });

  // ================================================================ 3b
  describe('Aturan waktu diatur saat deploy (demo testnet)', function () {
    const PENDEK = { batasKonsumsi: 20 * 60, ambangPeringatan: 5 * 60 };
    let alamatUtama;
    before(function () { alamatUtama = alamat; });
    after(async function () {
      alamat = alamatUtama;
      // Teks pesan "Batas … sudah lewat" ikut kontrak yang terakhir dibaca; kembalikan ke kontrak utama (4 jam).
      await MBGChainClient.hubungkan(provider, { address: alamat, abi: artefak.abi }).aturanWaktu();
    });

    it('kontrak utama memakai aturan BGN: 4 jam, peringatan 60 menit', async function () {
      assert.equal(Number(await baca('BATAS_KONSUMSI')), 4 * 3600);
      assert.equal(Number(await baca('AMBANG_PERINGATAN')), 3600);
      const klien = MBGChainClient.hubungkan(provider, { address: alamat, abi: artefak.abi });
      assert.deepEqual(await klien.aturanWaktu(), { batasKonsumsi: 4 * 3600, ambangPeringatan: 3600 });
    });

    it('constructor menolak aturan waktu yang tidak masuk akal (ParameterWaktuTidakValid)', async function () {
      const tidakValid = [[0, 300], [1200, 0], [1200, 1200], [1200, 1500]];
      for (const [batasKonsumsi, ambangPeringatan] of tidakValid) {
        const data = encodeDeployData({ abi: artefak.abi, bytecode: artefak.bytecode, args: argumenDeploy({ batasKonsumsi, ambangPeringatan }) });
        await assert.rejects(publik.call({ account: A.admin, data }), (e) => {
          const mentah = e.walk((x) => typeof x?.data === 'string' && x.data.startsWith('0x'))?.data;
          const galat = decodeErrorResult({ abi: artefak.abi, data: mentah });
          assert.equal(galat.errorName, 'ParameterWaktuTidakValid', `batas ${batasKonsumsi}, ambang ${ambangPeringatan}`);
          assert.deepEqual(galat.args.map(Number), [batasKonsumsi, ambangPeringatan]);
          return true;
        });
      }
    });

    it('batas pendek 20 menit bekerja: Aman → Mendekati batas → Kedaluwarsa, lalu penyajian ditolak', async function () {
      alamat = await pasangKontrak(PENDEK);
      assert.equal(Number(await baca('BATAS_KONSUMSI')), 1200);
      assert.equal(Number(await baca('AMBANG_PERINGATAN')), 300);
      await tx(A.admin, 'daftarkanOrganisasi', JENIS.SPPG, 'SPPG Uji');
      await tx(A.admin, 'daftarkanOrganisasi', JENIS.Mitra, 'Mitra Uji');
      await tx(A.admin, 'daftarkanOrganisasi', JENIS.Sekolah, 'SD Uji');
      await tx(A.admin, 'daftarkanPetugas', A.dapur, 1, 'Rina');
      await tx(A.admin, 'daftarkanPetugas', A.kurir, 2, 'Budi');
      await tx(A.admin, 'daftarkanPetugas', A.pic, 3, 'Sinta');
      const id = await batchBaru(100, 3);
      const masak = await tx(A.dapur, 'catatSelesaiMasak', id, FOTO);
      await tx(A.kurir, 'ambilBatch', id);
      await tx(A.pic, 'terimaBatch', id, 100, TANPA_FOTO);
      const waktuMasak = Number((await baca('lihatBatch', id)).waktuMasak);
      assert.equal(Number(masak.events.BatchSelesaiMasak.batasKonsumsi), waktuMasak + 1200);

      await majukan(14);
      assert.equal(Number((await baca('cekKelayakan', id)).status), KELAYAKAN.Aman);
      await majukan(2);                                      // ±16 menit: sisa < 5 menit
      assert.equal(Number((await baca('cekKelayakan', id)).status), KELAYAKAN.MendekatiBatas);
      await majukan(5);                                      // ±21 menit: lewat batas
      assert.equal(Number((await baca('cekKelayakan', id)).status), KELAYAKAN.Kedaluwarsa);
      await ditolak(A.pic, 'catatPenyajian', [id, 100], 'BatasWaktuTerlewati');

      // Klien membaca aturan dari kontrak, jadi pesan untuk pengguna menyebut 20 menit, bukan 4 jam.
      const klien = MBGChainClient.hubungkan(provider, { address: alamat, abi: artefak.abi });
      assert.deepEqual(await klien.aturanWaktu(), PENDEK);
      await klien.masuk(A.pic);
      await assert.rejects(klien.catatPenyajian(id, 100), (e) => {
        assert.equal(e.kode, 'BatasWaktuTerlewati');
        assert.match(e.message, /Batas 20 menit sudah lewat/);
        return true;
      });
      const r = await tx(A.pic, 'tolakBatch', id, ALASAN.LewatBatasWaktu, 100, '', FOTO);
      assert.equal(Number(r.events.BatchDitolak.alasan), ALASAN.LewatBatasWaktu);
    });
  });

  // ================================================================ 3c
  describe('Bukti foto lapangan (hash di chain, foto di database)', function () {
    it('selesai masak wajib berfoto: hash kosong ditolak (BuktiFotoWajib)', async function () {
      const id = await batchBaru();
      await ditolak(A.dapur, 'catatSelesaiMasak', [id, TANPA_FOTO], 'BuktiFotoWajib');
      const r = await tx(A.dapur, 'catatSelesaiMasak', id, FOTO);
      assert.equal(r.events.BatchSelesaiMasak.hashFoto, FOTO, 'hash foto tercatat di event');
    });

    it('penolakan wajib berfoto, penerimaan dan insiden boleh tanpa foto', async function () {
      const id = await batchBaru();
      await tx(A.dapur, 'catatSelesaiMasak', id, FOTO);
      await tx(A.kurir, 'ambilBatch', id);
      const terima = await tx(A.pic, 'terimaBatch', id, 120, TANPA_FOTO);
      assert.equal(terima.events.BatchDiterima.hashFoto, TANPA_FOTO);
      await ditolak(A.pic, 'tolakBatch', [id, ALASAN.KondisiTidakLayak, 120, '', TANPA_FOTO], 'BuktiFotoWajib');
      const fotoTolak = `0x${'cd'.repeat(32)}`;
      const tolak = await tx(A.pic, 'tolakBatch', id, ALASAN.KondisiTidakLayak, 120, '', fotoTolak);
      assert.equal(tolak.events.BatchDitolak.hashFoto, fotoTolak);
      const fotoInsiden = `0x${'ef'.repeat(32)}`;
      const insiden = await tx(A.puskesmas, 'laporkanInsiden', id, 'Sampel diambil', fotoInsiden);
      assert.equal(insiden.events.InsidenDilaporkan.hashFoto, fotoInsiden);
    });

    it('klien membaca hash foto per tahap dari event (foto tanpa lampiran dilewati)', async function () {
      const klien = MBGChainClient.hubungkan(provider, { address: alamat, abi: artefak.abi });
      const id = await batchDiSekolah();
      const fotoTolak = `0x${'12'.repeat(32)}`;
      await tx(A.pic, 'tolakBatch', id, ALASAN.KondisiTidakLayak, 120, '', fotoTolak);
      const hash = await klien.hashFotoBatch(id);
      assert.deepEqual(hash.map((h) => [h.tahap, h.hashFoto]), [['masak', FOTO], ['tolak', fotoTolak]]);
      assert.ok(hash.every((h) => /^0x[0-9a-f]{64}$/.test(h.txHash)));
    });
  });

  // ================================================================ 4
  describe('Insiden dan keterbukaan data', function () {
    it('insiden hanya dari sekolah tujuan atau Puskesmas, setelah batch diterima', async function () {
      const belum = await batchBaru();
      await ditolak(A.puskesmas, 'laporkanInsiden', [belum, 'Mual', TANPA_FOTO], 'StatusTidakSesuai');
      const id = await batchDiSekolah();
      await tx(A.pic, 'catatPenyajian', id, 120);
      await ditolak(A.kurir, 'laporkanInsiden', [id, 'Mual', TANPA_FOTO], 'BukanPetugas');
      await ditolak(A.picLain, 'laporkanInsiden', [id, 'Mual', TANPA_FOTO], 'BatchOrganisasiLain');
      await tx(A.pic, 'laporkanInsiden', id, '3 siswa mual setelah makan', TANPA_FOTO);
      await tx(A.puskesmas, 'laporkanInsiden', id, 'Pemeriksaan sampel makanan', TANPA_FOTO);
      assert.equal(Number((await baca('lihatBatch', id)).jumlahInsiden), 2);
    });

    it('siapa pun bisa membaca data batch tanpa akun terdaftar', async function () {
      const id = await batchBaru();
      const b = await publik.readContract({ address: alamat, abi: artefak.abi, functionName: 'lihatBatch', args: [id], account: A.orangLuar });
      assert.equal(b.menu, MENU);
      await ditolak(A.orangLuar, 'lihatBatch', [9999], 'BatchTidakDitemukan');
    });
  });

  // ================================================================ 5
  describe('Klien viem untuk front-end', function () {
    let klien;
    before(function () {
      klien = MBGChainClient.hubungkan(provider, { address: alamat, abi: artefak.abi });
    });

    it('membaca peran dan organisasi akun saat masuk', async function () {
      const admin = await klien.masuk(A.admin);
      assert.equal(admin.admin, true);
      const p = await klien.masuk(A.pic);
      assert.deepEqual([p.nama, p.peran, p.organisasi, p.admin], ['Sinta', 'Sekolah', 'SDN Rawa Indah 03', false]);
      await assert.rejects(klien.masuk(A.orangLuar), (e) => e instanceof KesalahanMBG && e.kode === 'BukanPetugas');
      await klien.masuk(A.pic);
    });

    it('menampilkan batch lengkap dengan status kelayakan dan riwayat', async function () {
      const id = await batchDiSekolah();
      const b = await klien.batch(`B-${String(id).padStart(4, '0')}`);
      assert.equal(b.statusTeks, 'Diterima');
      assert.equal(b.kelayakanTeks, 'Aman');
      assert.deepEqual(b.riwayat.map((r) => r.tahap), ['Didaftarkan', 'Selesai masak', 'Diambil kurir', 'Diterima sekolah']);
      assert.deepEqual(b.riwayat.slice(1).map((r) => r.oleh), ['Rina', 'Budi', 'Sinta']);
      const daftar = await klien.daftarBatch({ sekolahId: ORG.sekolah });
      assert.ok(daftar.some((x) => x.id === id));
    });

    it('mengirim transaksi dengan tahap memeriksa → disiapkan → menunggu → tercatat', async function () {
      const id = await batchDiSekolah();
      const tahap = [];
      const bukti = await klien.catatPenyajian(id, 118, { onStatus: (t) => tahap.push(t) });
      assert.deepEqual(tahap, ['memeriksa', 'disiapkan', 'menunggu', 'tercatat']);
      assert.match(bukti.txHash, /^0x[0-9a-f]{64}$/);
      assert.equal(bukti.event.BatchDisajikan.porsiDisajikan, 118);
    });

    describe('Coba lagi setelah koneksi putus tidak mencatat dua kali', function () {
      /** Kirim sekali sambil merekam jejak kiriman yang dilaporkan klien sebelum transaksi dikirim. */
      async function kirimDenganJejak(aksi) {
        let jejak;
        const bukti = await aksi({ onStatus: (tahap, data) => { if (tahap === 'disiapkan') jejak = data; } });
        return { bukti, jejak };
      }
      const jumlahBatch = async () => Number(await baca('jumlahBatch'));
      const nonce = (akun) => publik.getTransactionCount({ address: akun });

      it('melaporkan jejak kiriman (nonce akun dan blok) sebelum transaksi dikirim', async function () {
        await klien.masuk(A.dapur);
        const sebelum = await nonce(A.dapur);
        const tahap = [];
        const bukti = await klien.daftarkanBatch(ORG.sekolah, MENU, 100, { onStatus: (t, d) => tahap.push([t, d]) });
        assert.deepEqual(tahap.map(([t]) => t), ['memeriksa', 'disiapkan', 'menunggu', 'tercatat']);
        assert.equal(tahap[1][1].nonce, sebelum);
        assert.ok(tahap[1][1].blokAwal < bukti.blok);
        assert.equal(bukti.dipulihkan, undefined);
      });

      it('jawaban node hilang setelah transaksi masuk blok: bukti lama dikembalikan, batch tidak terdaftar ganda', async function () {
        await klien.masuk(A.dapur);
        const awal = await jumlahBatch();
        const { bukti, jejak } = await kirimDenganJejak((opsi) => klien.daftarkanBatch(ORG.sekolah, MENU, 100, opsi));
        assert.equal(await jumlahBatch(), awal + 1);
        // Aplikasi tidak pernah menerima hash (jawaban eth_sendTransaction hilang), jadi hanya punya nonce + blok.
        const tahap = [];
        const ulang = await klien.daftarkanBatch(ORG.sekolah, MENU, 100, { lanjutan: jejak, onStatus: (t) => tahap.push(t) });
        assert.deepEqual(tahap, ['memeriksa', 'tercatat']);
        assert.equal(ulang.dipulihkan, true);
        assert.deepEqual([ulang.txHash, ulang.blok, ulang.waktu, ulang.gas], [bukti.txHash, bukti.blok, bukti.waktu, bukti.gas]);
        assert.equal(ulang.event.BatchDidaftarkan.id, bukti.event.BatchDidaftarkan.id);
        assert.equal(await jumlahBatch(), awal + 1, 'tidak ada batch kedua');
        assert.equal(await nonce(A.dapur), jejak.nonce + 1, 'tidak ada transaksi kedua');
      });

      it('koneksi putus saat menunggu konfirmasi: hash yang sudah diketahui dipakai untuk membaca bukti', async function () {
        await klien.masuk(A.pic);
        const id = await batchBaru(120);
        await tx(A.dapur, 'catatSelesaiMasak', id, FOTO);
        await tx(A.kurir, 'ambilBatch', id);
        const { bukti, jejak } = await kirimDenganJejak((opsi) => klien.terimaBatch(id, 118, null, opsi));
        const ulang = await klien.terimaBatch(id, 118, null, { lanjutan: { ...jejak, txHash: bukti.txHash } });
        assert.equal(ulang.dipulihkan, true);
        assert.equal(ulang.txHash, bukti.txHash);
        assert.equal(ulang.event.BatchDiterima.porsiDiterima, 118);
        assert.equal(getAddress(ulang.dari), getAddress(A.pic));
        assert.equal(await nonce(A.pic), jejak.nonce + 1);
      });

      it('kiriman lama tidak pernah sampai: transaksi dikirim dengan nonce yang sama, tepat satu kali', async function () {
        await klien.masuk(A.pic);
        const id = await batchDiSekolah(120);
        const jejak = { nonce: await nonce(A.pic), blokAwal: Number(await publik.getBlockNumber()) };
        const tahap = [];
        const bukti = await klien.laporkanInsiden(id, 'Dua siswa mual', null, { lanjutan: jejak, onStatus: (t) => tahap.push(t) });
        assert.deepEqual(tahap, ['memeriksa', 'menunggu', 'tercatat'], 'jejak lama dipakai, tidak dibuat jejak baru');
        assert.equal(bukti.dipulihkan, undefined);
        assert.equal(await nonce(A.pic), jejak.nonce + 1);
        assert.equal((await klien.batch(id)).jumlahInsiden, 1);
        // mengulang sekali lagi dengan jejak yang sama tetap menghasilkan satu laporan
        const ulang = await klien.laporkanInsiden(id, 'Dua siswa mual', null, { lanjutan: jejak });
        assert.equal(ulang.txHash, bukti.txHash);
        assert.equal((await klien.batch(id)).jumlahInsiden, 1);
      });

      it('nonce jejak dipakai transaksi lain (akun dipakai di perangkat lain): kiriman baru tetap tercatat sekali', async function () {
        await klien.masuk(A.dapur);
        const awal = await jumlahBatch();
        const jejak = { nonce: await nonce(A.dapur), blokAwal: Number(await publik.getBlockNumber()) };
        await tx(A.dapur, 'daftarkanBatch', ORG.sekolah, 'Menu dari perangkat lain', 50); // memakai nonce itu
        const bukti = await klien.daftarkanBatch(ORG.sekolah, MENU, 100, { lanjutan: jejak });
        assert.equal(bukti.dipulihkan, undefined, 'bukan bukti transaksi perangkat lain');
        assert.equal(bukti.event.BatchDidaftarkan.porsi, 100);
        assert.equal(await jumlahBatch(), awal + 2);
      });

      it('node menolak nonce saat dikirim (berbarengan dengan perangkat lain): diperiksa ulang, lalu tercatat sekali', async function () {
        await klien.masuk(A.dapur);
        const awal = await jumlahBatch();
        const jejak = { nonce: await nonce(A.dapur), blokAwal: Number(await publik.getBlockNumber()) };
        await tx(A.dapur, 'daftarkanBatch', ORG.sekolah, 'Menu dari perangkat lain', 50);
        // Pemeriksaan pertama terjadi sesaat sebelum transaksi perangkat lain masuk blok, jadi belum melihatnya.
        const asli = klien._periksaKiriman.bind(klien);
        let panggilan = 0;
        klien._periksaKiriman = (...a) => { panggilan += 1; return panggilan === 1 ? Promise.resolve({}) : asli(...a); };
        let bukti;
        try { bukti = await klien.daftarkanBatch(ORG.sekolah, MENU, 100, { lanjutan: jejak }); } finally { delete klien._periksaKiriman; }
        assert.equal(panggilan, 2, 'penolakan nonce dari node memicu pemeriksaan ulang');
        assert.equal(bukti.event.BatchDidaftarkan.porsi, 100);
        assert.equal(await jumlahBatch(), awal + 2);
      });

      it('gagal jaringan saat mengirim tidak dianggap galat nonce: dilaporkan sebagai gagal jaringan dengan jejaknya', async function () {
        await klien.masuk(A.dapur);
        const awal = await jumlahBatch();
        const asli = klien.dompet.writeContract;
        const tahap = [];
        klien.dompet.writeContract = async () => { throw new TypeError('fetch failed: {"method":"eth_sendTransaction","params":[{"nonce":"0x1"}]}'); };
        try {
          await assert.rejects(
            klien.daftarkanBatch(ORG.sekolah, MENU, 100, { onStatus: (t, d) => tahap.push([t, d]) }),
            (e) => e.jenis === 'jaringan',
          );
        } finally { klien.dompet.writeContract = asli; }
        assert.deepEqual(tahap.map(([t]) => t), ['memeriksa', 'disiapkan', 'gagal']);
        assert.equal(await jumlahBatch(), awal);
        // setelah koneksi pulih, jejak yang sama dipakai untuk mengirim: tepat satu batch
        const bukti = await klien.daftarkanBatch(ORG.sekolah, MENU, 100, { lanjutan: tahap[1][1] });
        assert.equal(bukti.dipulihkan, undefined);
        assert.equal(await jumlahBatch(), awal + 1);
      });

      it('jejak yang sama dengan isi panggilan berbeda tidak dianggap bukti kiriman ini', async function () {
        await klien.masuk(A.pic);
        const id = await batchDiSekolah(120);
        const { jejak } = await kirimDenganJejak((opsi) => klien.catatPenyajian(id, 120, opsi));
        // nonce itu memang terpakai, tetapi oleh penyajian 120 porsi; panggilan 119 porsi harus diperiksa kontrak sendiri
        await assert.rejects(klien.catatPenyajian(id, 119, { lanjutan: jejak }), (e) => e.jenis === 'ditolak' && e.kode === 'StatusTidakSesuai');
        assert.equal((await klien.batch(id)).porsiSelesai, 120);
      });

      it('mengirim ulang tanpa jejak ditolak kontrak untuk tahap yang dijaga status', async function () {
        await klien.masuk(A.pic);
        const id = await batchBaru(120);
        await tx(A.dapur, 'catatSelesaiMasak', id, FOTO);
        await tx(A.kurir, 'ambilBatch', id);
        await klien.terimaBatch(id, 118, null);
        await assert.rejects(klien.terimaBatch(id, 118, null), (e) => e.jenis === 'ditolak' && e.kode === 'StatusTidakSesuai');
        assert.equal((await klien.batch(id)).porsiDiterima, 118);
      });

      after(async function () { await klien.masuk(A.pic); });
    });

    it('penyajian yang lewat batas saat konfirmasi tidak mengubah status, lalu penolakan "lewat batas" diterima', async function () {
      const id = await batchDiSekolah(120);
      const { batasKonsumsi } = await klien.batch(id);
      await majukan(241); // batas terlewat setelah form dibuka
      await assert.rejects(klien.catatPenyajian(id, 120), (e) => {
        assert.equal(e.jenis, 'ditolak');
        assert.equal(e.kode, 'BatasWaktuTerlewati');
        assert.equal(e.detail.batasKonsumsi, batasKonsumsi, 'batas dari error kontrak sama dengan batas batch');
        return true;
      });
      const sesudah = await klien.batch(id);
      assert.equal(sesudah.statusTeks, 'Diterima');
      assert.equal((await klien.jejakAudit(id)).some((e) => e.event === 'BatchDisajikan'), false);
      const bukti = await klien.tolakBatch(id, ALASAN.LewatBatasWaktu, 120, 'lewat saat konfirmasi', FOTO);
      assert.equal(bukti.event.BatchDitolak.porsiDitolak, 120);
      assert.equal((await klien.batch(id)).statusTeks, 'Ditolak');
    });

    it('menerjemahkan penolakan kontrak menjadi pesan untuk pengguna', async function () {
      const id = await batchDiSekolah();
      await majukan(250);
      const tahap = [];
      await assert.rejects(klien.catatPenyajian(id, 100, { onStatus: (t) => tahap.push(t) }), (e) => {
        assert.equal(e.jenis, 'ditolak');
        assert.equal(e.kode, 'BatasWaktuTerlewati');
        assert.match(e.message, /4 jam/);
        return true;
      });
      assert.deepEqual(tahap, ['memeriksa', 'gagal']);
    });

    it('menyediakan daftar organisasi, petugas, dan semua batch untuk admin & pengawas', async function () {
      const [org, petugas, semua] = await Promise.all([klien.daftarOrganisasi(), klien.daftarPetugas(), klien.semuaBatch()]);
      assert.equal(org.length, 6);
      assert.deepEqual(org[2], { id: 3, jenis: 3, jenisTeks: 'Sekolah', nama: 'SDN Rawa Indah 03' });
      assert.ok(petugas.some((p) => p.nama === 'Sinta' && p.aktif));
      assert.ok(petugas.some((p) => p.nama === 'Petugas Sementara' && !p.aktif));
      assert.equal(semua.length, Number(await baca('jumlahBatch')));
    });

    it('alat demo dapat memajukan jam blockchain lokal', async function () {
      const sebelum = await klien.waktuChain();
      const sesudah = await klien.majukanWaktuLokal(15);
      assert.ok(sesudah - sebelum >= 15 * 60);
    });

    it('mengenali pesan gagal jaringan dari Node maupun browser', function () {
      for (const pesan of ['fetch failed', 'Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed']) {
        assert.equal(terjemahkanError(new TypeError(pesan)).jenis, 'jaringan', pesan);
      }
    });

    it('melaporkan gagal jaringan bila node tidak bisa dihubungi', async function () {
      const putus = MBGChainClient.hubungkan('http://127.0.0.1:9', { address: alamat, abi: artefak.abi });
      await assert.rejects(putus.batch(1), (e) => e instanceof KesalahanMBG && e.jenis === 'jaringan');
    });
  });
});
