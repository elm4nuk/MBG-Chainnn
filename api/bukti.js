// Vercel Function: foto bukti lapangan di /api/bukti. Foto disimpan di Supabase (Postgres + Storage),
// blockchain hanya menyimpan hash-nya. Logika ada di server/bukti.js. Env: SUPABASE_URL, SUPABASE_SECRET_KEY
// (lihat docs/VERCEL-ENV.md dan docs/supabase-bukti.sql).
import { layananBuktiDariEnv } from '../server/bukti.js';
// Import statis (bukan require dinamis): pelacak berkas Vercel pasti ikut mengemas JSON ini ke dalam Function.
import kontrak from '../frontend/public/kontrak-sepolia.json' with { type: 'json' };

let layanan;
let galatAwal;
try {
  layanan = layananBuktiDariEnv(process.env, kontrak);
} catch (e) {
  galatAwal = e.message; // mis. SUPABASE_URL belum diisi; pesan tidak memuat kunci
}

export default {
  async fetch(request) {
    if (!layanan) {
      return new Response(JSON.stringify({ error: `[BuktiBelumSiap] Penyimpanan foto belum dikonfigurasi: ${galatAwal}` }), {
        status: 503, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    return layanan.tangani(request);
  },
};
