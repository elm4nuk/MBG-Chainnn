// Aturan alur PIC sekolah di sisi aplikasi (UC-04, UC-06, UC-07). Kontrak tetap menjadi penentu akhir; fungsi di
// sini hanya memastikan layar menawarkan tindakan yang benar dan menolak isian yang pasti ditolak kontrak.
// Modul murni (tanpa React) agar bisa diuji langsung: lihat test/aturan-pic.test.js.

export const STATUS = { Terdaftar: 0, SelesaiMasak: 1, DalamPerjalanan: 2, Diterima: 3, Disajikan: 4, Ditolak: 5 };
export const ALASAN_LEWAT = 1;
export const ALASAN_KONDISI = 2;
export const ALASAN_LAIN = 3;

/**
 * Tindakan yang tersedia untuk PIC pada satu batch.
 * Status batch dan kelayakan waktu dinilai terpisah: batch Diterima yang lewat batas tetap berstatus Diterima,
 * hanya Sajikan yang dinonaktifkan.
 * @param b batch dari klien  @param k hasil kelayakan(b, jamChain)  @param sekolahId organisasi PIC yang login
 */
export function tindakanPic(b, k, sekolahId) {
  const kosong = { terima: false, sajikan: false, sajikanTerkunci: false, tolak: false, lapor: false, milik: false };
  if (!b || b.sekolahId !== sekolahId) return kosong; // batch sekolah lain: tidak ada tindakan
  const lewat = k.kode === 3;
  return {
    milik: true,
    terima: b.status === STATUS.DalamPerjalanan,            // termasuk penerimaan terlambat (lewat batas)
    sajikan: b.status === STATUS.Diterima && !lewat,
    sajikanTerkunci: b.status === STATUS.Diterima && lewat, // tombol tampil tetapi nonaktif
    tolak: b.status === STATUS.Diterima,
    lapor: b.status >= STATUS.Diterima,                     // insiden boleh dilaporkan setelah batch diterima
  };
}

const angka = (v) => {
  const teks = String(v ?? '').trim();
  if (!/^\d+$/.test(teks)) return 0;
  const n = Number(teks);
  return Number.isSafeInteger(n) ? n : 0;
};

/** Batas atas porsi untuk tiap alur: terima ≤ porsi dikirim; sajikan/tolak ≤ porsi diterima. */
export const maksPorsi = (alur, b) => (alur === 'terima' ? b.porsi : b.porsiDiterima);

/** Pesan galat untuk jumlah porsi, atau '' bila sah. */
export function periksaPorsi(alur, nilai, b) {
  const n = angka(nilai);
  const maks = maksPorsi(alur, b);
  const kata = { terima: 'diterima', sajikan: 'disajikan', tolak: 'ditolak' }[alur];
  if (n < 1) return `Isi jumlah porsi yang ${kata}, minimal 1.`;
  if (n > maks) return alur === 'terima'
    ? `Tidak bisa lebih dari ${maks} porsi yang dikirim dapur.`
    : `Tidak bisa lebih dari ${maks} porsi yang diterima.`;
  return '';
}

/** Alasan "lewat batas" hanya tersedia setelah batas konsumsi benar-benar lewat (kontrak: BelumKedaluwarsa). */
export const alasanTersedia = (kode, lewat) => kode !== ALASAN_LEWAT || !!lewat;

/** Alasan bawaan saat form Tolak dibuka. */
export const alasanAwal = (lewat) => (lewat ? ALASAN_LEWAT : ALASAN_KONDISI);

/** Pesan galat form penolakan { alasan, porsi } (kosong bila sah). */
export function periksaTolak({ alasan, porsi }, b, lewat) {
  const g = {};
  if (![ALASAN_LEWAT, ALASAN_KONDISI, ALASAN_LAIN].includes(alasan)) g.alasan = 'Pilih alasan penolakan.';
  else if (!alasanTersedia(alasan, lewat)) g.alasan = 'Batch belum melewati batas 4 jam. Pilih alasan lain.';
  const p = periksaPorsi('tolak', porsi, b);
  if (p) g.porsi = p;
  return g;
}

/** Form penyajian sah bila ketiga pemeriksaan kondisi dicentang, jumlah porsi sah, dan batas belum lewat. */
export function periksaSajikan({ cek, porsi }, b, lewat) {
  const g = {};
  if (lewat) g.waktu = 'Batas 4 jam sudah lewat. Batch ini tidak bisa disajikan.';
  if (!Array.isArray(cek) || cek.length < 3 || cek.some((c) => !c)) g.cek = 'Centang ketiga pemeriksaan kondisi dulu.';
  const p = periksaPorsi('sajikan', porsi, b);
  if (p) g.porsi = p;
  return g;
}

/**
 * Jenis layar setelah transaksi gagal:
 * 'jaringan' → isian disimpan, tawarkan Coba lagi; 'batas' → penyajian ditolak kontrak karena batas terlewat saat
 * konfirmasi, arahkan ke penolakan; 'basi' → status batch sudah berubah (mis. dicatat rekan), muat ulang; 'ditolak' lainnya.
 */
export function jenisGagal(error) {
  if (!error) return 'ditolak';
  if (error.jenis === 'jaringan') return 'jaringan';
  if (error.kode === 'BatasWaktuTerlewati') return 'batas';
  if (error.kode === 'StatusTidakSesuai') return 'basi';
  return 'ditolak';
}

/** Event kontrak yang membuktikan tiap alur PIC sudah tercatat. */
export const EVENT_ALUR = { terima: 'BatchDiterima', sajikan: 'BatchDisajikan', tolak: 'BatchDitolak' };

/** Apakah status batch sudah mencerminkan alur ini (dipakai untuk mencegah transaksi ganda saat "Coba lagi"). */
export function sudahTercatat(alur, b) {
  if (!b) return false;
  if (alur === 'terima') return b.status >= STATUS.Diterima;
  if (alur === 'sajikan') return b.status === STATUS.Disajikan;
  if (alur === 'tolak') return b.status === STATUS.Ditolak;
  return false;
}

/** Urutan beranda PIC: batch diterima urut tenggat terdekat; peringatan utama = yang sudah lewat batas dulu. */
export function kelompokBeranda(daftar) {
  const datang = daftar.filter((x) => x.b.status === STATUS.DalamPerjalanan).sort((p, q) => p.k.batas - q.k.batas);
  const diterima = daftar.filter((x) => x.b.status === STATUS.Diterima).sort((p, q) => p.k.batas - q.k.batas);
  const disiapkan = daftar.filter((x) => x.b.status <= STATUS.SelesaiMasak);
  const selesai = daftar.filter((x) => x.b.status >= STATUS.Disajikan);
  const lewat = diterima.filter((x) => x.k.kode === 3);
  const mendekati = diterima.filter((x) => x.k.kode === 2);
  return { datang, diterima, disiapkan, selesai, lewat, mendekati, utama: lewat[0] || mendekati[0] || null };
}
