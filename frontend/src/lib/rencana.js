// Rencana batch dapur: rekap per sekolah dari data blockchain, saran porsi, dan daftar rencana.
// Rencana masih bisa berubah, jadi disimpan di browser perangkat ini (localStorage), bukan di blockchain. Yang tercatat
// permanen hanya batch yang dibuat dari rencana. Modul murni (tanpa React): lihat test/riwayat-rencana.test.js.
import { waktuAkhir } from './riwayat.js';

export const MAKS_PORSI = 5000;
const CONTOH_SARAN = 3; // jumlah batch disajikan terakhir yang dipakai untuk saran porsi

const dua = (n) => String(n).padStart(2, '0');
/** Detik → 'YYYY-MM-DD' menurut waktu perangkat. `tambah` = geser hari, mis. 1 untuk besok. */
export function tanggalIso(detik, tambah = 0) {
  const d = new Date(detik * 1000);
  d.setDate(d.getDate() + tambah);
  return `${d.getFullYear()}-${dua(d.getMonth() + 1)}-${dua(d.getDate())}`;
}
/** 'YYYY-MM-DD' → detik (tengah hari waktu perangkat), untuk ditampilkan lewat format.js → tanggal(). */
export const detikDariIso = (iso) => new Date(`${iso}T12:00:00`).getTime() / 1000;

/**
 * Rekap per sekolah dari semua batch dapur ini.
 * Saran porsi = porsi disajikan tertinggi dari 3 batch terakhir yang disajikan. Dipakai yang tertinggi, bukan rata-rata,
 * supaya satu hari yang sepi tidak membuat porsi berikutnya kurang. Belum ada yang disajikan: pakai porsi batch terakhir.
 */
export function rekapSekolah(batch, sekolah) {
  return sekolah.map(({ id, nama }) => {
    const milik = batch.filter((b) => b.sekolahId === id).sort((p, q) => q.id - p.id);
    const saji = milik.filter((b) => b.status === 4).sort((p, q) => waktuAkhir(q) - waktuAkhir(p));
    const contoh = saji.slice(0, CONTOH_SARAN);
    return {
      id, nama,
      jumlah: milik.length,
      disajikan: saji.length,
      ditolak: milik.filter((b) => b.status === 5).length,
      terakhir: milik[0] || null,
      porsiDikirim: saji.reduce((n, b) => n + b.porsi, 0),
      porsiDisajikan: saji.reduce((n, b) => n + b.porsiSelesai, 0),
      contoh: contoh.length,
      saran: contoh.length ? Math.max(...contoh.map((b) => b.porsiSelesai)) : milik[0]?.porsi || 0,
    };
  });
}

/** Menu yang pernah dipakai, terbaru dulu, tanpa duplikat. */
export const menuPernah = (batch, maks = 8) => [...new Set([...batch].sort((p, q) => q.id - p.id).map((b) => b.menu))].slice(0, maks);

// ------------------------------------------------------------ penyimpanan

/** Rencana dipisah per kontrak dan per dapur, supaya demo lokal dan testnet (atau dua dapur) tidak tercampur. */
export const kunciRencana = (kontrak, organisasiId) => `mbgchain.rencana.${kontrak?.chainId}.${kontrak?.address}.${organisasiId}`;

export function bacaRencana(kunci, gudang = globalThis.localStorage) {
  try {
    const isi = JSON.parse(gudang.getItem(kunci) || '[]');
    return Array.isArray(isi) ? isi.filter((r) => r?.id && r.sekolahId && r.tanggal) : [];
  } catch { return []; }
}
/** false bila browser menolak menyimpan (mis. penyimpanan penuh atau diblokir). */
export function tulisRencana(kunci, daftar, gudang = globalThis.localStorage) {
  try { gudang.setItem(kunci, JSON.stringify(daftar)); return true; } catch { return false; }
}

// ------------------------------------------------------------ isian

/** Pesan galat satu rencana { menu, porsi, tanggal } (kosong bila sah). Tanggal lampau ditolak. */
export function periksaRencana({ menu, porsi, tanggal }, hariIni) {
  const g = {};
  if (String(menu ?? '').trim().length < 3) g.menu = 'Isi menu yang direncanakan.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal || '')) g.tanggal = 'Pilih tanggal.';
  else if (tanggal < hariIni) g.tanggal = 'Tanggal sudah lewat. Pilih hari ini atau setelahnya.';
  const n = Number(porsi);
  if (!Number.isInteger(n) || n < 1) g.porsi = 'Jumlah porsi minimal 1.';
  else if (n > MAKS_PORSI) g.porsi = 'Jumlah porsi terlalu besar untuk satu batch.';
  return g;
}

/**
 * Batch yang dibuat dari rencana ini, atau null. Dicocokkan dengan data kontrak karena chain lokal dan demo browser bisa
 * diulang dari awal, sehingga kode batch lama bisa hilang atau menunjuk batch sekolah lain.
 * `batch` null (belum dimuat): percaya catatan yang tersimpan.
 */
export function batchDariRencana(r, batch) {
  if (!r.kodeBatch) return null;
  if (!batch) return r.kodeBatch;
  return batch.some((b) => b.kode === r.kodeBatch && b.sekolahId === r.sekolahId) ? r.kodeBatch : null;
}

/** Kelompok per tanggal, terdekat dulu. Rencana lampau yang sudah jadi batch tidak ditampilkan supaya daftar tidak menumpuk. */
export function kelompokRencana(daftar, batch, hariIni) {
  const per = new Map();
  for (const r of daftar) {
    const kode = batchDariRencana(r, batch);
    if (kode && r.tanggal < hariIni) continue;
    if (!per.has(r.tanggal)) per.set(r.tanggal, []);
    per.get(r.tanggal).push({ ...r, kodeBatch: kode });
  }
  return [...per].sort(([p], [q]) => (p < q ? -1 : 1)).map(([tanggal, isi]) => ({
    tanggal, isi,
    terlewat: tanggal < hariIni,
    porsi: isi.reduce((n, r) => n + r.porsi, 0),
    belum: isi.filter((r) => !r.kodeBatch).length,
  }));
}
