// Vercel Function: relayer demo testnet di /api/rpc (vercel.json menulis ulang /rpc ke sini).
// Semua logika ada di server/relayer.js supaya bisa diuji dan dipakai juga oleh `npm run testnet:dev`.
// Environment Variables (Vercel → Settings → Environment Variables): lihat docs/VERCEL-ENV.md.
import { relayerDariEnv } from '../server/relayer.js';

let relayer;
let galatAwal;
try {
  relayer = relayerDariEnv();
} catch (e) {
  galatAwal = e.message; // mis. AKUN_DEMO_KEYS belum diisi; pesan tidak memuat kunci
}

export default {
  async fetch(request) {
    if (!relayer) {
      return new Response(JSON.stringify({
        jsonrpc: '2.0', id: null,
        error: { code: -32603, message: `[RelayerBelumSiap] Relayer demo belum dikonfigurasi: ${galatAwal}` },
      }), { status: 503, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
    }
    return relayer.tangani(request);
  },
};
