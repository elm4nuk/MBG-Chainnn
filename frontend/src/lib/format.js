// Format tampilan dan aturan kelayakan, sama dengan smart contract yang terhubung.
// Aturan waktu (detik) dibaca dari kontrak saat aplikasi terhubung (sesi.jsx → aturWaktu). Nilai awal = aturan BGN
// (4 jam, peringatan 60 menit); kontrak demo testnet bisa memakai batas pendek, mis. 20 menit.
const WAKTU = { batasKonsumsi: 4 * 3600, ambangPeringatan: 3600 };
export function aturWaktu({ batasKonsumsi, ambangPeringatan }) {
  Object.assign(WAKTU, { batasKonsumsi, ambangPeringatan });
}
/** Lama batas konsumsi dalam detik. */
export const lamaBatas = () => WAKTU.batasKonsumsi;
/** 14400 → "4 jam", 1200 → "20 menit", 5400 → "1 jam 30 menit". */
export function teksDurasi(detik) {
  const j = Math.floor(detik / 3600);
  const m = Math.round((detik % 3600) / 60);
  return [j && `${j} jam`, m && `${m} menit`].filter(Boolean).join(' ') || `${detik} detik`;
}
/** Teks batas konsumsi untuk layar, mis. "4 jam" atau "20 menit" di demo testnet. */
export const teksBatas = () => teksDurasi(WAKTU.batasKonsumsi);
/** Ambang "mendekati batas" selalu dalam menit, mis. "60 menit". */
export const teksAmbang = () => `${Math.round(WAKTU.ambangPeringatan / 60)} menit`;
// Label kelayakan waktu mengikuti desain Figma v2 ("Lewat batas"); di kontrak nilainya Kedaluwarsa.
export const KELAYAKAN = ['Belum dimasak', 'Aman', 'Mendekati batas', 'Lewat batas'];
export const NADA_KELAYAKAN = ['netral', 'ok', 'warn', 'bad'];
export const ALASAN = [
  { kode: 1, get teks() { return `Lewat batas ${teksBatas()}`; }, get ringkas() { return `lewat batas ${teksBatas()}`; } },
  { kode: 2, teks: 'Kondisi tidak layak', ringkas: 'kondisi tidak layak' },
  { kode: 3, teks: 'Alasan lain', ringkas: 'alasan lain' },
];
export const BERANDA_PERAN = { 1: '/dapur', 2: '/kurir', 3: '/sekolah', 4: '/puskesmas' };
export const berandaUntuk = (p) => (p?.admin ? '/admin' : BERANDA_PERAN[p?.jenis] || '/masuk');
/** Sebutan singkat peran untuk sapaan dan chip akun. */
export const SEBUTAN_PERAN = { 1: 'Dapur', 2: 'Kurir', 3: 'PIC Sekolah', 4: 'Puskesmas' };
export const sebutanPeran = (p) => (p?.admin ? 'Admin BGN' : SEBUTAN_PERAN[p?.jenis] || p?.peran || 'Petugas');

/** Hitung kelayakan dari waktu selesai masak dan jam chain saat ini (untuk hitung mundur di layar). */
export function kelayakan(b, sekarang) {
  if (!b.waktuMasak) return { kode: 0, sisa: 0, lewat: 0, batas: 0, persen: 0 };
  const batas = b.waktuMasak + WAKTU.batasKonsumsi;
  const persen = Math.min(100, Math.max(0, ((sekarang - b.waktuMasak) / WAKTU.batasKonsumsi) * 100));
  if (sekarang > batas) return { kode: 3, sisa: 0, lewat: sekarang - batas, batas, persen: 100 };
  const sisa = batas - sekarang;
  return { kode: sisa <= WAKTU.ambangPeringatan ? 2 : 1, sisa, lewat: 0, batas, persen };
}

/** Nada & teks status batch untuk badge. Status batch terpisah dari kelayakan waktu. */
export function statusBatch(b) {
  return [
    { nada: 'netral', teks: 'Terdaftar' },
    { nada: 'pend', teks: 'Siap diambil' },
    { nada: 'pend', teks: 'Dalam perjalanan' },
    { nada: 'pend', teks: 'Diterima' },
    { nada: 'ok', teks: 'Disajikan' },
    { nada: 'bad', teks: 'Ditolak' },
  ][b.status];
}

const titik = (s) => s.replace(':', '.');
export const jam = (t) => (t ? titik(new Date(t * 1000).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })) : '—');
export const jamDetik = (t) => new Date(t * 1000).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).replaceAll(':', '.');
export const tanggal = (t) => new Date(t * 1000).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
/** 15 Des 2026: untuk tabel. */
export const tanggalRingkas = (t) => new Date(t * 1000).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

/** Sapaan menurut jam (jam chain): pagi, siang, sore, malam. */
export function sapaan(t) {
  const j = new Date(t * 1000).getHours();
  if (j >= 4 && j < 11) return 'Selamat pagi';
  if (j >= 11 && j < 15) return 'Selamat siang';
  if (j >= 15 && j < 18) return 'Selamat sore';
  return 'Selamat malam';
}

/** 2700 → "45 m", 5700 → "1 j 35 m" */
export function durasi(detik) {
  const m = Math.max(0, Math.round(detik / 60));
  const j = Math.floor(m / 60);
  return j ? `${j} j ${m % 60} m` : `${m} m`;
}

/** Durasi dalam kalimat: 1500 → "25 menit", 5700 → "1 jam 35 menit". */
export function durasiKata(detik) {
  const m = Math.max(0, Math.round(detik / 60));
  const j = Math.floor(m / 60);
  if (!j) return `${m} menit`;
  return m % 60 ? `${j} jam ${m % 60} menit` : `${j} jam`;
}

/** Untuk angka besar di kartu kelayakan: { besar: '45 menit', satuan: 'lagi' } atau { besar: '3 j 25 m', satuan: 'tersisa' }. */
export function durasiBesar(detik, lewat = false) {
  const m = Math.max(0, Math.round(detik / 60));
  const j = Math.floor(m / 60);
  if (j) return { besar: `${j} j ${m % 60} m`, satuan: lewat ? 'lewat batas' : 'tersisa' };
  return { besar: `${m} menit`, satuan: lewat ? 'lewat batas' : 'lagi' };
}

export const pendek = (h, a = 8, b = 6) => (h ? `${h.slice(0, a)}…${h.slice(-b)}` : '');
export const angkaID = (n) => Number(n).toLocaleString('id-ID');
export const namaDepan = (nama) => String(nama || '').trim().split(/\s+/)[0] || '';

/** Ambil kode batch dari isi QR: "B-0002", "b2", atau URL ".../#/verifikasi/B-0002". */
export function kodeDariTeks(teks) {
  const m = String(teks || '').trim().match(/B-?(\d{1,6})\s*$/i) || String(teks || '').match(/verifikasi\/B-?(\d{1,6})/i);
  return m ? `B-${m[1].padStart(4, '0')}` : null;
}

/** Demo testnet Sepolia? (kontrak-sepolia.json). Dipakai untuk teks waktu tunggu dan tautan Etherscan. */
export const diTestnet = (kontrak) => Number(kontrak?.chainId) === 11155111;
/** Tautan Etherscan untuk tx atau alamat; string kosong di jaringan lokal / demo browser. */
export const urlEtherscan = (kontrak, jenis, nilai) => (diTestnet(kontrak) && nilai ? `https://sepolia.etherscan.io/${jenis === 'tx' ? 'tx' : 'address'}/${nilai}` : '');
