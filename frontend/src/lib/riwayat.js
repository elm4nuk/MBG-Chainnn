// Saringan riwayat batch untuk dapur, kurir, dan PIC sekolah. Modul murni (tanpa React) agar bisa diuji langsung:
// lihat test/riwayat-rencana.test.js.

export const STATUS_RIWAYAT = [
  { kode: 'semua', teks: 'Semua', cocok: () => true },
  { kode: 'jalan', teks: 'Berjalan', cocok: (b) => b.status < 4 },
  { kode: 'saji', teks: 'Disajikan', cocok: (b) => b.status === 4 },
  { kode: 'tolak', teks: 'Ditolak', cocok: (b) => b.status === 5 },
];
/** hari: 1 = hari ini saja, 7 = hari ini dan 6 hari sebelumnya; 0 = tanpa batas. */
export const PERIODE = [
  { kode: 'semua', teks: 'Semua waktu', hari: 0 },
  { kode: 'hari', teks: 'Hari ini', hari: 1 },
  { kode: 'pekan', teks: '7 hari terakhir', hari: 7 },
  { kode: 'bulan', teks: '30 hari terakhir', hari: 30 },
];
export const SARINGAN_AWAL = { cari: '', status: 'semua', periode: 'semua', mitra: '' };

/** Waktu catatan terakhir batch (detik). */
export const waktuAkhir = (b) => b.riwayat.at(-1)?.waktu || 0;

/** Awal hari (00.00 waktu perangkat) dari `hari` terakhir, dalam detik. */
export function awalPeriode(hari, sekarang) {
  if (!hari) return 0;
  const d = new Date(sekarang * 1000);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (hari - 1));
  return d.getTime() / 1000;
}

const kecil = (s) => String(s ?? '').toLocaleLowerCase('id-ID');

/**
 * Saring dan urutkan riwayat, catatan terbaru dulu.
 * `jumlah` per status dihitung setelah saringan lain diterapkan, supaya angka di tombol status sama dengan isi daftarnya.
 * @param mitra 'sekolah' | 'dapur': pihak lain yang bisa dipilih di saringan (nilainya id organisasi)
 */
export function saringRiwayat(daftar, saringan, sekarang, mitra = 'sekolah') {
  const s = { ...SARINGAN_AWAL, ...saringan };
  const cari = kecil(s.cari).trim();
  const sejak = awalPeriode(PERIODE.find((p) => p.kode === s.periode)?.hari || 0, sekarang);
  const dasar = daftar
    .filter((b) => waktuAkhir(b) >= sejak)
    .filter((b) => !s.mitra || String(b[`${mitra}Id`]) === String(s.mitra))
    .filter((b) => !cari || kecil(`${b.kode} ${b.sekolah} ${b.dapur} ${b.menu}`).includes(cari))
    .sort((p, q) => waktuAkhir(q) - waktuAkhir(p) || q.id - p.id);
  const jumlah = Object.fromEntries(STATUS_RIWAYAT.map((x) => [x.kode, dasar.filter(x.cocok).length]));
  const cocok = (STATUS_RIWAYAT.find((x) => x.kode === s.status) || STATUS_RIWAYAT[0]).cocok;
  return { hasil: dasar.filter(cocok), jumlah };
}

/** Pilihan sekolah/dapur yang benar-benar ada di riwayat, urut nama. */
export function pilihanMitra(daftar, mitra = 'sekolah') {
  const unik = new Map(daftar.map((b) => [b[`${mitra}Id`], b[mitra]]));
  return [...unik].map(([id, nama]) => ({ id, nama })).sort((p, q) => p.nama.localeCompare(q.nama, 'id-ID'));
}
