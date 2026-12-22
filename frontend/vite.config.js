import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Aplikasi memanggil blockchain lewat /rpc (proxy ke node), jadi tidak ada masalah CORS
// dan HP di jaringan yang sama juga bisa memakai aplikasi (npm run app:host).
// Alamat node dibaca dari RPC_URL di file .env folder mbg-chain (default Ganache lokal port 8545).
//
// Mode "testnet" (npm run testnet:dev / testnet:build / testnet:preview) memakai kontrak Sepolia. Di Vercel, /rpc
// dilayani Vercel Function api/rpc.js; di laptop, /rpc dilayani middleware di bawah yang memanggil relayer yang SAMA
// (server/relayer.js) dengan kunci dari .env, jadi tidak perlu login Vercel atau `vercel dev` untuk mencoba.
//
// Mode "pages" (npm run pages:build) membuat versi GitHub Pages: tanpa node dan tanpa proxy, blockchain Ganache
// berjalan di browser pengunjung (src/lib/chainBrowser.js) dan kontrak di-deploy dari build/MBGChain.json.
/** Middleware /rpc untuk mode testnet: Request Node → Request Web → relayer.tangani() → Response. */
function relayerLokal(env) {
  let relayer;
  // Kurung kurawal penting: nilai yang dikembalikan configureServer dianggap Vite sebagai hook lanjutan.
  const pasang = (server) => { server.middlewares.use('/rpc', async (req, res) => {
    try {
      relayer ||= (await import(pathToFileURL(fileURLToPath(new URL('../server/relayer.js', import.meta.url))).href)).relayerDariEnv(env);
      const isi = [];
      for await (const c of req) isi.push(c);
      const headers = new Headers(Object.entries(req.headers).filter(([, v]) => typeof v === 'string'));
      const jawab = await relayer.tangani(new Request('http://lokal/rpc', {
        method: req.method, headers, body: req.method === 'POST' ? Buffer.concat(isi) : undefined,
      }));
      res.statusCode = jawab.status;
      jawab.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(await jawab.text());
    } catch (e) {
      res.statusCode = 503;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32603, message: `[RelayerBelumSiap] ${e.message}` } }));
    }
  }); };
  return { name: 'mbg-relayer-lokal', configureServer: pasang, configurePreviewServer: pasang };
}

/**
 * Middleware /api/bukti (foto bukti lapangan) untuk dev & preview lokal: kode yang sama dengan Vercel Function
 * api/bukti.js (server/bukti.js). Mode lokal menyimpan foto di disk (deployments/bukti/); mode testnet memakai
 * Supabase kalau SUPABASE_URL di-set, kalau tidak juga disk. Layanan dibuat ulang kalau alamat kontrak berubah
 * (misalnya setelah npm run deploy ulang saat Vite masih jalan).
 */
function buktiLokal(env, testnet) {
  const berkasKontrak = fileURLToPath(new URL(`./public/${testnet ? 'kontrak-sepolia' : 'kontrak'}.json`, import.meta.url));
  let layanan;
  let alamat;
  async function ambilLayanan() {
    const kontrak = JSON.parse(readFileSync(berkasKontrak, 'utf8'));
    if (layanan && alamat === kontrak.address) return layanan;
    const modul = (rel) => import(pathToFileURL(fileURLToPath(new URL(rel, import.meta.url))).href);
    const { buatLayananBukti, penyimpananSupabase } = await modul('../server/bukti.js');
    const { penyimpananDisk } = await modul('../server/bukti-disk.js');
    const penyimpanan = testnet && env.SUPABASE_URL
      ? penyimpananSupabase({ url: env.SUPABASE_URL, kunci: env.SUPABASE_SECRET_KEY, bucket: env.SUPABASE_BUCKET || undefined })
      : penyimpananDisk(env.BUKTI_FOLDER || undefined);
    layanan = buatLayananBukti({ penyimpanan, kontrak: kontrak.address, chainId: kontrak.chainId, kodeDemo: env.DEMO_KODE || '' });
    alamat = kontrak.address;
    return layanan;
  }
  const pasang = (server) => { server.middlewares.use('/api/bukti', async (req, res) => {
    try {
      const l = await ambilLayanan();
      const isi = [];
      for await (const c of req) isi.push(c);
      const headers = new Headers(Object.entries(req.headers).filter(([, v]) => typeof v === 'string'));
      const jawab = await l.tangani(new Request(`http://lokal/api/bukti${req.url.replace(/^\//, '')}`, {
        method: req.method, headers, body: req.method === 'POST' ? Buffer.concat(isi) : undefined,
      }));
      res.statusCode = jawab.status;
      jawab.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(Buffer.from(await jawab.arrayBuffer()));
    } catch (e) {
      res.statusCode = 503;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ error: `[BuktiBelumSiap] ${e.message}` }));
    }
  }); };
  return { name: 'mbg-bukti-lokal', configureServer: pasang, configurePreviewServer: pasang };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('..', import.meta.url)), '');
  const RPC_URL = env.RPC_URL || process.env.RPC_URL || 'http://127.0.0.1:8545';
  const HTTPS = (env.MBG_HTTPS || process.env.MBG_HTTPS) === '1';
  const root = fileURLToPath(new URL('..', import.meta.url));
  const berkasTls = (nama, bawaan) => readFileSync(env[nama] || process.env[nama] || fileURLToPath(new URL(bawaan, import.meta.url)));
  const https = HTTPS ? {
    key: berkasTls('HTTPS_KEY', '../.cert/mbg-chain-key.pem'),
    cert: berkasTls('HTTPS_CERT', '../.cert/mbg-chain-cert.pem'),
  } : undefined;
  const proxy = { '/rpc': { target: RPC_URL, changeOrigin: true, rewrite: (p) => p.replace(/^\/rpc/, '') } };
  const pages = mode === 'pages';
  const testnet = mode === 'testnet';
  const berkas = (rel) => fileURLToPath(new URL(rel, import.meta.url));
  if (pages && !existsSync(berkas('../build/MBGChain.json'))) {
    throw new Error('build/MBGChain.json belum ada. Jalankan npm run pages:build (sudah termasuk npm run compile).');
  }
  return {
    base: pages ? (env.PAGES_BASE || '/MBG-Chainnn/') : '/',
    plugins: [react(), ...(testnet ? [relayerLokal({ ...process.env, ...env })] : []), ...(pages ? [] : [buktiLokal({ ...process.env, ...env }, testnet)])],
    resolve: {
      alias: {
        '@client': berkas('../client/mbgchain.js'),
        '@bukti': berkas('../server/bukti.js'),
        '@skenario': berkas('../client/skenario-demo.js'),
        '@mode-chain': berkas(pages ? './src/lib/chainBrowser.js' : './src/lib/chainTanpa.js'),
        ...(pages ? { '@artefak': berkas('../build/MBGChain.json') } : {}),
      },
    },
    server: { port: Number(env.APP_PORT || process.env.APP_PORT || 5173), https, proxy: testnet ? undefined : proxy },
    preview: { port: Number(env.PREVIEW_PORT || process.env.PREVIEW_PORT || 4173), https, proxy: testnet ? undefined : proxy },
    // Build Pages ditulis ke folder terpisah.
    build: { chunkSizeWarningLimit: 1200, ...(pages ? { outDir: 'dist-pages', emptyOutDir: true } : {}) },
  };
});
