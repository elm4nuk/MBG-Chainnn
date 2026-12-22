// Vercel Function: foto bukti lapangan di /api/bukti. Foto disimpan di Supabase (Postgres + Storage),
// blockchain hanya menyimpan hash-nya. Logika ada di server/bukti.js. Env: SUPABASE_URL, SUPABASE_SECRET_KEY
// (lihat docs/VERCEL-ENV.md dan docs/supabase-bukti.sql).
import { createRequire } from 'node:module';
import { layananBuktiDariEnv } from '../server/bukti.js';

// Pola `const require = createRequire(…)` + require('…json') sengaja sama dengan server/relayer.js: pelacak berkas
// Vercel mengenali pola ini, sehingga kontrak-sepolia.json ikut dikemas ke dalam Function.
const require = createRequire(import.meta.url);
let layanan;
let galatAwal;
try {
  layanan = layananBuktiDariEnv(process.env, require('../frontend/public/kontrak-sepolia.json'));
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
