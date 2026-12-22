// Layanan foto bukti lapangan: FOTO disimpan di database/penyimpanan berkas (off-chain), blockchain hanya mencatat
// SHA-256-nya (bytes32) di event kontrak. Analogi game: foto = screenshot, hash = "kode checksum" screenshot itu yang
// ditulis permanen di blockchain. Kalau screenshot di database diganti, checksum-nya tidak cocok lagi.
//
//   POST /api/bukti?batch=7&tahap=masak&akun=0x…   body = byte foto (JPEG/PNG/WebP, maks 1,5 MB)
//        → { hash, tahap, batch, … }   hash dihitung ULANG di server, bukan dipercaya dari klien
//   GET  /api/bukti?batch=7                          → { foto: [{ hash, tahap, akun, tipe, ukuran, dibuat }] }
//   GET  /api/bukti?berkas=0x<hash>                  → byte foto
//
// Alurnya: aplikasi mengunggah foto dulu (dapat hash), baru mengirim transaksi berisi hash itu. Foto yang hash-nya
// tidak pernah tercatat di chain (transaksi batal) tetap ada di database, tapi UI menandainya "belum tercatat".
//
// File ini sengaja hanya memakai Web API (fetch, Request, Response) + viem, supaya kode yang SAMA jalan di:
//   - Vercel Function api/bukti.js        → penyimpananSupabase (Postgres + Storage)
//   - middleware Vite mode lokal          → penyimpananDisk (server/bukti-disk.js)
//   - build GitHub Pages (chain di browser) → penyimpananMemori (hilang saat halaman dimuat ulang, sama seperti chain-nya)
import { getAddress, isAddress, sha256 } from 'viem';

export const TAHAP_FOTO = ['masak', 'terima', 'tolak', 'insiden'];
/** Batas ukuran setelah dikompres di HP. Vercel Function menerima body maks 4,5 MB. */
export const UKURAN_MAKS = 1_500_000;
const EKSTENSI = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const POLA_HASH = /^0x[0-9a-f]{64}$/;

/** Jenis gambar dari "magic bytes" (bukan dari header Content-Type yang bisa dipalsukan). */
export function tipeGambar(b) {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  const teks = (i, n) => String.fromCharCode(...b.subarray(i, i + n));
  if (b.length > 12 && teks(0, 4) === 'RIFF' && teks(8, 4) === 'WEBP') return 'image/webp';
  return null;
}

/** SHA-256 byte foto → '0x…' (64 hex), format bytes32 yang sama dengan yang dicatat kontrak. */
export const hashFoto = (bytes) => sha256(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));

class GalatBukti extends Error {
  constructor(status, kode, pesan) {
    super(`[${kode}] ${pesan}`);
    this.status = status;
  }
}

// ---------------------------------------------------------------------------------------------- penyimpanan

/** Untuk test dan build GitHub Pages: semua di memori. */
export function penyimpananMemori() {
  const berkas = new Map();
  const baris = [];
  return {
    jenis: 'memori',
    async simpanBerkas(path, bytes, tipe) { berkas.set(path, { bytes: new Uint8Array(bytes), tipe }); },
    async ambilBerkas(path) { return berkas.get(path) || null; },
    async tambahBaris(r) {
      const ada = baris.find((x) => x.kontrak === r.kontrak && x.batch === r.batch && x.tahap === r.tahap && x.hash === r.hash);
      if (!ada) baris.push(r);
      return ada || r;
    },
    async daftar({ kontrak, batch }) { return baris.filter((x) => x.kontrak === kontrak && x.batch === batch); },
    async cariHash({ kontrak, hash }) { return baris.find((x) => x.kontrak === kontrak && x.hash === hash) || null; },
  };
}

/**
 * Supabase lewat REST biasa (tanpa paket tambahan): Storage untuk byte foto, PostgREST untuk tabel bukti_foto.
 * Skema tabel + bucket: docs/supabase-bukti.sql. Kunci = secret key (sb_secret_…) atau service_role lama (eyJ…),
 * HANYA di server (Environment Variables Vercel). Bucket dibuat privat: foto hanya keluar lewat /api/bukti.
 */
export function penyimpananSupabase({ url, kunci, bucket = 'bukti-foto', tabel = 'bukti_foto', fetch: ambil = globalThis.fetch }) {
  if (!url || !kunci) throw new Error('SUPABASE_URL dan SUPABASE_SECRET_KEY wajib diisi.');
  const dasar = url.replace(/\/+$/, '');
  const kepala = (tambahan = {}) => ({
    apikey: kunci,
    ...(kunci.startsWith('eyJ') ? { authorization: `Bearer ${kunci}` } : {}), // kunci JWT lama juga dipakai sebagai Bearer
    ...tambahan,
  });
  async function periksa(r, apa) {
    if (r.ok) return r;
    const isi = (await r.text().catch(() => '')).slice(0, 200);
    throw new GalatBukti(502, 'PenyimpananGagal', `Database foto menolak ${apa} (HTTP ${r.status}). ${isi}`.trim());
  }
  const keBaris = (x) => ({
    chainId: Number(x.chain_id), kontrak: x.kontrak, batch: Number(x.batch_id), tahap: x.tahap, hash: x.hash,
    path: x.path, tipe: x.tipe, ukuran: Number(x.ukuran), akun: x.akun, dibuat: x.dibuat_pada,
  });
  return {
    jenis: 'supabase',
    async simpanBerkas(path, bytes, tipe) {
      // Nama berkas = hash isinya, jadi unggah ulang foto yang sama aman (x-upsert).
      await periksa(await ambil(`${dasar}/storage/v1/object/${bucket}/${path}`, {
        method: 'POST', headers: kepala({ 'content-type': tipe, 'x-upsert': 'true', 'cache-control': 'max-age=31536000' }), body: bytes,
      }), 'menyimpan berkas');
    },
    async ambilBerkas(path) {
      const r = await ambil(`${dasar}/storage/v1/object/${bucket}/${path}`, { headers: kepala() });
      if (r.status === 400 || r.status === 404) return null;
      await periksa(r, 'membaca berkas');
      return { bytes: new Uint8Array(await r.arrayBuffer()), tipe: r.headers.get('content-type') || 'image/jpeg' };
    },
    async tambahBaris(b) {
      const r = await periksa(await ambil(`${dasar}/rest/v1/${tabel}?on_conflict=kontrak,batch_id,tahap,hash`, {
        method: 'POST',
        headers: kepala({ 'content-type': 'application/json', prefer: 'resolution=ignore-duplicates,return=representation' }),
        body: JSON.stringify({
          chain_id: b.chainId, kontrak: b.kontrak, batch_id: b.batch, tahap: b.tahap, hash: b.hash,
          path: b.path, tipe: b.tipe, ukuran: b.ukuran, akun: b.akun,
        }),
      }), 'menyimpan data foto');
      const [baru] = await r.json();
      return baru ? keBaris(baru) : b; // kosong = baris yang sama sudah ada
    },
    async daftar({ kontrak, batch }) {
      const q = new URLSearchParams({ kontrak: `eq.${kontrak}`, batch_id: `eq.${batch}`, order: 'dibuat_pada.asc', select: '*' });
      const r = await periksa(await ambil(`${dasar}/rest/v1/${tabel}?${q}`, { headers: kepala() }), 'membaca daftar foto');
      return (await r.json()).map(keBaris);
    },
    async cariHash({ kontrak, hash }) {
      const q = new URLSearchParams({ kontrak: `eq.${kontrak}`, hash: `eq.${hash}`, limit: '1', select: '*' });
      const r = await periksa(await ambil(`${dasar}/rest/v1/${tabel}?${q}`, { headers: kepala() }), 'mencari foto');
      const [x] = await r.json();
      return x ? keBaris(x) : null;
    },
  };
}

/** Penghitung sederhana per kunci per jendela waktu (in-memory, cukup untuk demo kelas). */
function pembatas(batas, jendelaMs) {
  const peta = new Map();
  return (kunci, sekarang = Date.now()) => {
    const isi = peta.get(kunci);
    if (!isi || sekarang - isi.mulai >= jendelaMs) {
      if (peta.size > 5000) peta.clear();
      peta.set(kunci, { mulai: sekarang, n: 1 });
      return true;
    }
    isi.n += 1;
    return isi.n <= batas;
  };
}

// ---------------------------------------------------------------------------------------------- layanan

/**
 * @param o.penyimpanan  salah satu penyimpanan di atas
 * @param o.kontrak      alamat kontrak MBGChain: foto dipisah per kontrak, jadi deploy ulang tidak mencampur data
 * @param o.chainId      dicatat di baris (informasi)
 * @param o.kodeDemo     opsional, sama dengan DEMO_KODE relayer: unggah wajib membawa header X-Demo-Kode
 */
export function buatLayananBukti({
  penyimpanan, kontrak, chainId = 0, kodeDemo = '', ukuranMaks = UKURAN_MAKS,
  batasUnggah = 20, batasBaca = 600, jendelaMs = 60_000, log = () => {},
}) {
  if (!penyimpanan) throw new Error('Layanan bukti butuh penyimpanan.');
  if (!kontrak || !isAddress(kontrak)) throw new Error('Alamat kontrak untuk layanan bukti tidak valid.');
  const k = getAddress(kontrak).toLowerCase();
  const bolehUnggah = pembatas(batasUnggah, jendelaMs);
  const bolehBaca = pembatas(batasBaca, jendelaMs);
  const pathBerkas = (hash, tipe) => `${chainId}/${k}/${hash.slice(2)}.${EKSTENSI[tipe]}`;
  const publik = (r) => ({ hash: r.hash, tahap: r.tahap, batch: r.batch, akun: r.akun, tipe: r.tipe, ukuran: r.ukuran, dibuat: r.dibuat });

  /** Simpan satu foto. Dipakai handler HTTP dan langsung oleh script seed. */
  async function unggah({ bytes, batch, tahap, akun }) {
    const b = Number(batch);
    if (!Number.isInteger(b) || b < 1) throw new GalatBukti(400, 'BatchTidakValid', 'Nomor batch tidak valid.');
    if (!TAHAP_FOTO.includes(tahap)) throw new GalatBukti(400, 'TahapTidakValid', `Tahap foto harus salah satu dari: ${TAHAP_FOTO.join(', ')}.`);
    if (!akun || !isAddress(akun)) throw new GalatBukti(400, 'AkunTidakValid', 'Alamat akun pengunggah tidak valid.');
    const isi = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (!isi.length) throw new GalatBukti(400, 'FotoKosong', 'Foto kosong.');
    if (isi.length > ukuranMaks) throw new GalatBukti(413, 'FotoTerlaluBesar', `Foto maksimal ${(ukuranMaks / 1e6).toFixed(1)} MB setelah dikompres.`);
    const tipe = tipeGambar(isi);
    if (!tipe) throw new GalatBukti(415, 'BukanFoto', 'Berkas harus foto JPEG, PNG, atau WebP.');
    const hash = hashFoto(isi);
    const path = pathBerkas(hash, tipe);
    await penyimpanan.simpanBerkas(path, isi, tipe);
    const r = await penyimpanan.tambahBaris({
      chainId: Number(chainId), kontrak: k, batch: b, tahap, hash, path, tipe, ukuran: isi.length,
      akun: getAddress(akun), dibuat: new Date().toISOString(),
    });
    return publik(r);
  }

  async function daftar(batch) {
    const b = Number(batch);
    if (!Number.isInteger(b) || b < 1) throw new GalatBukti(400, 'BatchTidakValid', 'Nomor batch tidak valid.');
    return (await penyimpanan.daftar({ kontrak: k, batch: b })).map(publik);
  }

  /** Byte foto berdasarkan hash, atau null kalau tidak ada. */
  async function berkas(hash) {
    const h = String(hash || '').toLowerCase();
    if (!POLA_HASH.test(h)) throw new GalatBukti(400, 'HashTidakValid', 'Hash foto tidak valid.');
    const r = await penyimpanan.cariHash({ kontrak: k, hash: h });
    if (!r) return null;
    return penyimpanan.ambilBerkas(r.path);
  }

  /** Handler Web Standard (Vercel Function `fetch`, middleware Vite lewat adaptor, atau langsung di browser). */
  async function tangani(request) {
    const json = (isi, status = 200) => new Response(JSON.stringify(isi), {
      status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
    const url = new URL(request.url);
    const ip = (request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'lokal').split(',')[0].trim();
    const mulai = Date.now();
    try {
      if (request.method === 'GET') {
        if (!bolehBaca(ip)) throw new GalatBukti(429, 'TerlaluBanyakPermintaan', 'Terlalu banyak permintaan. Tunggu satu menit.');
        if (url.searchParams.has('berkas')) {
          const f = await berkas(url.searchParams.get('berkas'));
          if (!f) return json({ error: '[FotoTidakAda] Foto tidak ditemukan di database.' }, 404);
          // Nama = hash isi, jadi isinya tidak pernah berubah: aman disimpan lama di cache browser.
          return new Response(f.bytes, { headers: { 'content-type': f.tipe, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
        }
        if (url.searchParams.has('batch')) return json({ foto: await daftar(url.searchParams.get('batch')) });
        return json({ layanan: 'Foto bukti MBG-Chain', penyimpanan: penyimpanan.jenis, kontrak: getAddress(k), kodeDemo: Boolean(kodeDemo) });
      }
      if (request.method !== 'POST') return json({ error: 'Gunakan GET atau POST.' }, 405);
      if (kodeDemo && request.headers.get('x-demo-kode') !== kodeDemo) throw new GalatBukti(401, 'KodeDemoSalah', 'Kode akses demo salah atau belum diisi.');
      if (!bolehUnggah(ip)) throw new GalatBukti(429, 'TerlaluBanyakPermintaan', 'Terlalu banyak unggahan foto. Tunggu satu menit.');
      const panjang = Number(request.headers.get('content-length') || 0);
      if (panjang > ukuranMaks) throw new GalatBukti(413, 'FotoTerlaluBesar', `Foto maksimal ${(ukuranMaks / 1e6).toFixed(1)} MB setelah dikompres.`);
      const bytes = new Uint8Array(await request.arrayBuffer());
      const hasil = await unggah({ bytes, batch: url.searchParams.get('batch'), tahap: url.searchParams.get('tahap'), akun: url.searchParams.get('akun') });
      log({ bukti: 'unggah', ip, batch: hasil.batch, tahap: hasil.tahap, ukuran: hasil.ukuran, ms: Date.now() - mulai });
      return json(hasil, 201);
    } catch (e) {
      const status = e instanceof GalatBukti ? e.status : 500;
      const pesan = e instanceof GalatBukti ? e.message : '[PenyimpananGagal] Database foto sedang bermasalah. Coba lagi sebentar.';
      log({ bukti: 'gagal', ip, status, pesan: String(e.message || e).replace(/https?:\/\/\S+/g, '[url]').slice(0, 160) });
      return json({ error: pesan }, status);
    }
  }

  return { tangani, unggah, daftar, berkas };
}

/** Layanan dari environment variables (Vercel). Kontrak dibaca dari frontend/public/kontrak-sepolia.json oleh pemanggil. */
export function layananBuktiDariEnv(env, kontrak) {
  return buatLayananBukti({
    penyimpanan: penyimpananSupabase({ url: env.SUPABASE_URL, kunci: env.SUPABASE_SECRET_KEY, bucket: env.SUPABASE_BUCKET || undefined }),
    kontrak: env.MBG_KONTRAK || kontrak.address,
    chainId: kontrak.chainId,
    kodeDemo: env.DEMO_KODE || '',
    log: (d) => console.log(JSON.stringify(d)),
  });
}
