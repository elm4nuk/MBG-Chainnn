// Klien foto bukti lapangan (lihat server/bukti.js). Foto dikompres di HP, diunggah ke /api/bukti (database), lalu
// SHA-256-nya dikirim ke smart contract. Saat ditampilkan, foto diunduh dan di-hash ULANG di browser lalu dibandingkan
// dengan hash di blockchain: kalau foto di database pernah diganti, lencananya berubah menjadi "tidak cocok".
// Mode GitHub Pages tidak punya server: layanan yang SAMA dijalankan di browser dengan penyimpanan memori.
import { UKURAN_MAKS, hashFoto } from '@bukti';

const ALAMAT = '/api/bukti';

/** Galat yang dimengerti useTx: jenis 'jaringan' → layar "coba lagi", 'ditolak' → pesan penolakan. */
function galat(jenis, kode, pesan) {
  return Object.assign(new Error(pesan), { name: 'KesalahanMBG', jenis, kode });
}

async function bacaJawaban(r) {
  const isi = await r.json().catch(() => ({}));
  if (r.ok) return isi;
  const m = /^\[(\w+)\]\s*(.*)$/.exec(isi.error || '');
  const kode = m?.[1] || 'FotoGagal';
  const pesan = m?.[2] || `Foto bukti gagal diproses (HTTP ${r.status}).`;
  // 4xx = isian ditolak (foto terlalu besar, bukan gambar, …); 5xx/429 = server/jaringan, boleh dicoba lagi
  throw galat(r.status >= 500 || r.status === 429 ? 'jaringan' : 'ditolak', kode, pesan);
}

/**
 * @param o.layanan  layanan bukti di browser (mode Pages). Tanpa ini, permintaan dikirim ke /api/bukti.
 * @param o.kodeDemo opsional, dikirim sebagai header X-Demo-Kode
 */
export function buatKlienBukti({ layanan = null, kodeDemo = '' } = {}) {
  const kirim = async (cari, init = {}) => {
    const headers = { ...(init.headers || {}), ...(kodeDemo ? { 'x-demo-kode': kodeDemo } : {}) };
    try {
      if (layanan) return await layanan.tangani(new Request(`http://browser${ALAMAT}?${cari}`, { ...init, headers }));
      return await fetch(`${ALAMAT}?${cari}`, { ...init, headers });
    } catch {
      throw galat('jaringan', 'Jaringan', 'Foto bukti belum terkirim. Periksa koneksi lalu coba lagi.');
    }
  };
  const cache = new Map(); // hash → Promise<{ url, cocok, ukuran }>

  return {
    /** Unggah foto (Blob/File). Hasil: hash SHA-256 '0x…' yang lalu dicatat di blockchain. */
    async unggah(foto, { batch, tahap, akun }) {
      const q = new URLSearchParams({ batch: String(batch), tahap, akun });
      const r = await kirim(q.toString(), { method: 'POST', headers: { 'content-type': foto.type || 'image/jpeg' }, body: foto });
      const { hash } = await bacaJawaban(r);
      // Jangan percaya buta pada server: hash yang dicatat di chain harus hash foto yang memang kita kirim.
      const lokal = hashFoto(new Uint8Array(await foto.arrayBuffer()));
      if (hash !== lokal) throw galat('ditolak', 'HashBerbeda', 'Server foto mengembalikan hash yang berbeda. Foto tidak dicatat.');
      return hash;
    },
    /** Daftar foto satu batch dari database: [{ hash, tahap, akun, ukuran, dibuat }]. */
    async daftar(batch) {
      return (await bacaJawaban(await kirim(new URLSearchParams({ batch: String(batch) }).toString()))).foto || [];
    },
    /** Unduh foto, hitung hash-nya di browser. Hasil { url, cocok } atau null kalau foto tidak ada di database. */
    ambil(hash) {
      if (!cache.has(hash)) {
        cache.set(hash, (async () => {
          const r = await kirim(new URLSearchParams({ berkas: hash }).toString());
          if (r.status === 404) return null;
          if (!r.ok) await bacaJawaban(r);
          const bytes = new Uint8Array(await r.arrayBuffer());
          const tipe = r.headers.get('content-type') || 'image/jpeg';
          return { url: URL.createObjectURL(new Blob([bytes], { type: tipe })), cocok: hashFoto(bytes) === hash, ukuran: bytes.length };
        })().catch((e) => { cache.delete(hash); throw e; }));
      }
      return cache.get(hash);
    },
  };
}

/**
 * Perkecil foto kamera (bisa 5–12 MB) jadi JPEG ±200–500 KB: sisi terpanjang maks 1600 px. Metadata EXIF (termasuk
 * lokasi GPS) ikut terbuang karena gambar digambar ulang di canvas. Hasil: Blob image/jpeg.
 */
export async function kompresFoto(berkas, { sisi = 1600, kualitas = 0.8 } = {}) {
  if (!berkas?.type?.startsWith('image/')) throw galat('ditolak', 'BukanFoto', 'Pilih berkas foto (JPG, PNG, atau WebP).');
  let gambar;
  try {
    gambar = await createImageBitmap(berkas, { imageOrientation: 'from-image' });
  } catch {
    if (berkas.size <= UKURAN_MAKS && /jpeg|png|webp/.test(berkas.type)) return berkas; // browser lama: kirim apa adanya
    throw galat('ditolak', 'BukanFoto', 'Foto tidak bisa dibaca. Coba ambil ulang dengan kamera.');
  }
  const skala = Math.min(1, sisi / Math.max(gambar.width, gambar.height));
  const kanvas = document.createElement('canvas');
  kanvas.width = Math.round(gambar.width * skala);
  kanvas.height = Math.round(gambar.height * skala);
  kanvas.getContext('2d').drawImage(gambar, 0, 0, kanvas.width, kanvas.height);
  gambar.close?.();
  for (const q of [kualitas, 0.65, 0.5]) {
    const blob = await new Promise((ok) => kanvas.toBlob(ok, 'image/jpeg', q));
    if (blob && blob.size <= UKURAN_MAKS) return blob;
  }
  throw galat('ditolak', 'FotoTerlaluBesar', 'Foto terlalu besar walau sudah dikompres. Ambil ulang dengan resolusi lebih kecil.');
}

export const LABEL_TAHAP = {
  masak: 'Selesai masak',
  terima: 'Diterima sekolah',
  tolak: 'Penolakan',
  insiden: 'Laporan insiden',
};

/**
 * Bungkus transaksi yang membawa foto untuk useTx: unggah foto dulu (status "mengunggah"), lalu kirim transaksi
 * dengan hash-nya. Tanpa foto: hash kosong. "Coba lagi" mengunggah ulang foto yang sama: aman, karena berkas
 * disimpan berdasarkan hash isinya (hasilnya sama, tidak dobel).
 * @param kirimTx (hashFoto | null, opsi) => Promise<bukti>
 */
export const aksiBerfoto = (bukti, foto, meta, kirimTx) => async (opsi) => {
  let hash = null;
  if (foto?.blob) {
    opsi?.onStatus?.('mengunggah');
    hash = await bukti.unggah(foto.blob, meta);
  }
  return kirimTx(hash, opsi);
};
