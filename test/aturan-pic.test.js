import assert from 'node:assert/strict';
import { describe, it } from 'mocha';
import { alasanTersedia, kelompokBeranda, periksaPorsi, periksaSajikan, tindakanPic } from '../frontend/src/lib/aturan.js';

describe('Alur PIC sekolah', () => {
  const sekolahId = 3;

  it('tetap mengizinkan penerimaan terlambat, lalu mengunci penyajian dan mengizinkan penolakan', () => {
    const dalamPerjalanan = { sekolahId, status: 2 };
    const diterima = { sekolahId, status: 3 };
    const lewat = { kode: 3 };
    assert.equal(tindakanPic(dalamPerjalanan, lewat, sekolahId).terima, true);
    assert.deepEqual(
      [tindakanPic(diterima, lewat, sekolahId).sajikan, tindakanPic(diterima, lewat, sekolahId).tolak],
      [false, true],
    );
    assert.equal(tindakanPic(diterima, lewat, sekolahId + 1).milik, false);
  });

  it('menerima hanya bilangan bulat positif dalam batas porsi', () => {
    const batch = { porsi: 120, porsiDiterima: 118 };
    assert.equal(periksaPorsi('terima', '120', batch), '');
    assert.equal(periksaPorsi('sajikan', '118', batch), '');
    for (const nilai of ['-1', '1.5', '1a', '', '0']) {
      assert.notEqual(periksaPorsi('sajikan', nilai, batch), '', nilai);
    }
    assert.match(periksaPorsi('sajikan', '119', batch), /118 porsi/);
  });

  it('memerlukan tiga pemeriksaan sebelum penyajian dan membuka alasan lewat batas hanya setelah tenggat', () => {
    const batch = { porsiDiterima: 120 };
    assert.ok(periksaSajikan({ cek: [true, false, true], porsi: '120' }, batch, false).cek);
    assert.deepEqual(periksaSajikan({ cek: [true, true, true], porsi: '120' }, batch, false), {});
    assert.ok(periksaSajikan({ cek: [true, true, true], porsi: '120' }, batch, true).waktu);
    assert.equal(alasanTersedia(1, false), false);
    assert.equal(alasanTersedia(1, true), true);
  });

  it('mendahulukan batch lewat batas dan mengurutkan batch diterima menurut tenggat', () => {
    const daftar = [
      { b: { status: 3, kode: 'B-0003' }, k: { kode: 1, batas: 400 } },
      { b: { status: 3, kode: 'B-0002' }, k: { kode: 2, batas: 300 } },
      { b: { status: 3, kode: 'B-0001' }, k: { kode: 3, batas: 200 } },
    ];
    const hasil = kelompokBeranda(daftar);
    assert.deepEqual(hasil.diterima.map(({ b }) => b.kode), ['B-0001', 'B-0002', 'B-0003']);
    assert.equal(hasil.utama.b.kode, 'B-0001');
  });
});
