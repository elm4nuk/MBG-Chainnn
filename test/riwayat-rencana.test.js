import assert from 'node:assert/strict';
import { describe, it } from 'mocha';
import { SARINGAN_AWAL, pilihanMitra, saringRiwayat } from '../frontend/src/lib/riwayat.js';
import { bacaRencana, batchDariRencana, kelompokRencana, periksaRencana, rekapSekolah, tanggalIso, tulisRencana } from '../frontend/src/lib/rencana.js';

const detik = (iso) => new Date(iso).getTime() / 1000; // tanpa zona = waktu perangkat, sama seperti di aplikasi
const SEKARANG = detik('2026-12-15T10:00:00');
const batch = (id, sekolahId, status, waktu, lain = {}) => ({
  id, kode: `B-${String(id).padStart(4, '0')}`, sekolahId, sekolah: `SDN ${sekolahId}`, dapurId: 1, dapur: 'SPPG A',
  menu: 'Nasi, ayam', porsi: 100, porsiSelesai: status >= 4 ? 100 : 0, status, riwayat: [{ tahap: 'x', waktu: detik(waktu) }], ...lain,
});

describe('Saringan riwayat batch', () => {
  const daftar = [
    batch(1, 3, 4, '2026-11-01T09:00:00'),
    batch(2, 3, 5, '2026-12-09T00:00:00', { menu: 'Nasi, ikan kembung' }),
    batch(3, 5, 4, '2026-12-08T23:59:00'),
    batch(4, 5, 2, '2026-12-15T08:00:00'),
  ];
  const kode = (s) => saringRiwayat(daftar, s, SEKARANG).hasil.map((b) => b.id);

  it('tanpa saringan menampilkan semua, catatan terbaru dulu', () => {
    assert.deepEqual(kode(SARINGAN_AWAL), [4, 2, 3, 1]);
  });

  it('menyaring menurut status, sekolah, dan kata pencarian tanpa peduli huruf besar', () => {
    assert.deepEqual(kode({ status: 'saji' }), [3, 1]);
    assert.deepEqual(kode({ status: 'jalan' }), [4]);
    assert.deepEqual(kode({ mitra: '3' }), [2, 1]);
    assert.deepEqual(kode({ cari: ' IKAN ' }), [2]);
    assert.deepEqual(kode({ cari: 'b-0003', status: 'tolak' }), []);
  });

  it('periode dihitung per hari kalender: 7 hari = hari ini dan 6 hari sebelumnya', () => {
    assert.deepEqual(kode({ periode: 'hari' }), [4]);
    assert.deepEqual(kode({ periode: 'pekan' }), [4, 2]);
    assert.deepEqual(kode({ periode: 'bulan' }), [4, 2, 3]);
  });

  it('angka per status mengikuti saringan lain', () => {
    assert.deepEqual(saringRiwayat(daftar, { mitra: 5, status: 'saji' }, SEKARANG).jumlah, { semua: 2, jalan: 1, saji: 1, tolak: 0 });
    assert.deepEqual(pilihanMitra(daftar), [{ id: 3, nama: 'SDN 3' }, { id: 5, nama: 'SDN 5' }]);
  });
});

describe('Rencana batch dapur', () => {
  const sekolah = [{ id: 3, nama: 'SDN 3' }, { id: 5, nama: 'SDN 5' }, { id: 9, nama: 'SDN 9' }];

  it('saran porsi = tertinggi dari 3 batch disajikan terakhir; batch ditolak dan batch lama tidak dihitung', () => {
    const data = [
      batch(1, 3, 4, '2026-12-01T09:00:00', { porsi: 200, porsiSelesai: 200 }),
      batch(2, 3, 4, '2026-12-10T09:00:00', { porsi: 120, porsiSelesai: 118 }),
      batch(3, 3, 4, '2026-12-11T09:00:00', { porsi: 120, porsiSelesai: 90 }),
      batch(4, 3, 4, '2026-12-12T09:00:00', { porsi: 120, porsiSelesai: 115 }),
      batch(5, 3, 5, '2026-12-13T09:00:00', { porsi: 300, porsiSelesai: 300 }),
      batch(6, 5, 1, '2026-12-14T09:00:00', { porsi: 80 }),
    ];
    const [a, b, c] = rekapSekolah(data, sekolah);
    assert.deepEqual([a.saran, a.jumlah, a.disajikan, a.ditolak, a.terakhir.id], [118, 5, 4, 1, 5]);
    assert.deepEqual([a.porsiDikirim, a.porsiDisajikan], [560, 523]);
    assert.deepEqual([b.saran, b.contoh], [80, 0]); // belum ada yang disajikan: pakai porsi terakhir
    assert.deepEqual([c.saran, c.terakhir], [0, null]);
  });

  it('memeriksa isian rencana', () => {
    const sah = { menu: 'Nasi, ayam', porsi: 120, tanggal: '2026-12-15' };
    assert.deepEqual(periksaRencana(sah, '2026-12-15'), {});
    assert.ok(periksaRencana({ ...sah, tanggal: '2026-12-14' }, '2026-12-15').tanggal);
    assert.ok(periksaRencana({ ...sah, tanggal: '' }, '2026-12-15').tanggal);
    assert.ok(periksaRencana({ ...sah, menu: ' a ' }, '2026-12-15').menu);
    for (const porsi of [0, '', 5001, 1.5]) assert.ok(periksaRencana({ ...sah, porsi }, '2026-12-15').porsi, String(porsi));
  });

  it('kode batch hanya dipercaya bila batch itu ada di kontrak untuk sekolah yang sama', () => {
    const r = { id: 'a', sekolahId: 3, kodeBatch: 'B-0007' };
    assert.equal(batchDariRencana(r, null), 'B-0007');
    assert.equal(batchDariRencana(r, [batch(7, 3, 0, '2026-12-15T09:00:00')]), 'B-0007');
    assert.equal(batchDariRencana(r, [batch(7, 5, 0, '2026-12-15T09:00:00')]), null); // chain diulang
    assert.equal(batchDariRencana(r, []), null);
  });

  it('mengelompokkan per tanggal dan menyembunyikan rencana lampau yang sudah jadi batch', () => {
    const hariIni = tanggalIso(SEKARANG);
    assert.equal(hariIni, '2026-12-15');
    assert.equal(tanggalIso(detik('2026-12-31T23:30:00'), 1), '2027-01-01');
    const r = (id, tanggal, kodeBatch) => ({ id, tanggal, sekolahId: 3, porsi: 50, kodeBatch });
    const hasil = kelompokRencana([r('a', '2026-12-16'), r('b', '2026-12-14', 'B-0001'), r('c', '2026-12-13'), r('d', '2026-12-16', 'B-0001')],
      [batch(1, 3, 0, '2026-12-14T09:00:00')], hariIni);
    assert.deepEqual(hasil.map((h) => [h.tanggal, h.terlewat, h.porsi, h.belum]), [['2026-12-13', true, 50, 1], ['2026-12-16', false, 100, 1]]);
  });

  it('penyimpanan tahan isi rusak dan browser yang menolak menyimpan', () => {
    const isi = new Map();
    const gudang = { getItem: (k) => isi.get(k) ?? null, setItem: (k, v) => isi.set(k, v) };
    const r = { id: 'a', sekolahId: 3, tanggal: '2026-12-16' };
    assert.equal(tulisRencana('k', [r], gudang), true);
    assert.deepEqual(bacaRencana('k', gudang), [r]);
    isi.set('k', '{rusak');
    assert.deepEqual(bacaRencana('k', gudang), []);
    assert.equal(tulisRencana('k', [r], { setItem() { throw new Error('penuh'); } }), false);
  });
});
