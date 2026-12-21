// Relayer demo testnet: "berpura-pura menjadi node dengan akun terbuka", seperti Hardhat lokal, supaya
// client/mbgchain.js dan halaman React tidak perlu tahu bedanya (lihat CLAUDE.md §4).
//
//   metode baca (allowlist)  → diteruskan ke RPC Sepolia (utama, lalu cadangan kalau utama gagal)
//   eth_accounts             → alamat 7 akun petugas demo
//   eth_sendTransaction      → diperiksa ketat, ditandatangani DI SERVER dengan kunci dari env, dikirim mentah
//   metode lain              → ditolak
//
// Aturan keamanan (URL relayer publik, saldo Sepolia terbatas):
//   1. `to` wajib alamat kontrak MBGChain, `value` wajib 0, deploy kontrak ditolak.
//   2. Selector fungsi wajib fungsi tulis yang ada di ABI kontrak.
//   3. `from` wajib salah satu akun petugas demo. Kunci admin/deployer TIDAK dipasang di relayer.
//   4. Gas dibatasi GAS_MAKS, saldo di bawah SALDO_MIN ditolak, rate limit per IP.
//   5. Kunci privat tidak pernah dikirim ke browser, tidak di-log, tidak masuk pesan error.
//   6. Opsional DEMO_KODE: kalau di-set, setiap permintaan wajib membawa header X-Demo-Kode yang cocok.
//
// Nonce: kalau klien mengirim nonce, relayer MEMAKAINYA apa adanya. Fitur "Coba lagi tidak mencatat dua kali" di
// client/mbgchain.js bergantung pada nonce yang sama; kalau relayer diam-diam mengganti nonce, transaksi bisa dobel.
// Bentrok nonce diteruskan ke klien sebagai error "nonce too low", dan klien sudah tahu cara menanganinya.
//
// Pesan error khusus relayer diawali kode dalam kurung siku, mis. "[SaldoDemoHabis] …", supaya klien bisa
// menerjemahkannya (lihat PESAN_ERROR di client/mbgchain.js).
import { createRequire } from 'node:module';
import { getAddress, parseEther, toFunctionSelector } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

export const METODE_BACA = new Set([
  'eth_chainId', 'net_version', 'eth_blockNumber', 'eth_call', 'eth_estimateGas', 'eth_gasPrice',
  'eth_maxPriorityFeePerGas', 'eth_feeHistory', 'eth_getBalance', 'eth_getCode', 'eth_getLogs',
  'eth_getBlockByNumber', 'eth_getBlockByHash', 'eth_getTransactionByHash', 'eth_getTransactionReceipt',
  'eth_getTransactionCount',
]);
export const RPC_CADANGAN_BAWAAN = 'https://ethereum-sepolia-rpc.publicnode.com';
// Selalu dicoba paling akhir, berurutan: RPC publik yang (dicek 21 Des 2026) masih menyimpan log blok lama. publicnode
// sudah memangkasnya ("pruned history unavailable"), padahal daftar petugas dan batch dibaca dari event sejak blok deploy.
// ethpandaops (Ethereum Foundation) melayani ±10.000 blok per eth_getLogs; drpc gratis hanya 100 blok (cadangan terakhir).
export const RPC_ARSIP_BAWAAN = ['https://rpc.sepolia.ethpandaops.io', 'https://sepolia.drpc.org'];
/**
 * Node menjawab, tetapi tidak bisa melayani permintaan ini: data lama sudah dipangkas, atau paketnya membatasi rentang
 * blok eth_getLogs (Alchemy gratis: 10 blok). Tanyakan ke hulu berikutnya.
 */
export const dataDipangkas = (error) => error?.code === 4444
  || /prun|history unavailable|missing trie node|archive|block range|range limit|free tier|too many blocks|exceed.*range/i.test(error?.message || '');

const BATAS_BODY = 64 * 1024;
const LEWATI_MS = 10 * 60_000;
const BATAS_BATCH = 25;

/** Error JSON-RPC milik relayer. kode = penanda untuk klien, code = kode JSON-RPC. */
class GalatRelayer extends Error {
  constructor(kode, pesan, code = -32000) {
    super(`[${kode}] ${pesan}`);
    this.code = code;
  }
}

const hex = (n) => `0x${BigInt(n).toString(16)}`;

/** Panggil RPC hulu lewat HTTP. Mengembalikan objek respons JSON-RPC apa adanya (termasuk error revert). */
function huluHttp(url, { timeout = 15_000 } = {}) {
  const fn = async (payload) => {
    const r = await fetch(url, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeout),
    });
    if (r.status === 429 || r.status >= 500) throw new Error(`RPC hulu HTTP ${r.status}`);
    return r.json();
  };
  fn.host = new URL(url).host; // untuk log; URL lengkap bisa berisi API key
  return fn;
}

/** Penghitung sederhana per kunci per jendela waktu. In-memory per instance (cukup untuk demo kelas). */
function pembatas(batas, jendelaMs) {
  const peta = new Map();
  return (kunci, sekarang = Date.now()) => {
    const isi = peta.get(kunci);
    if (!isi || sekarang - isi.mulai >= jendelaMs) {
      if (peta.size > 5000) peta.clear(); // jaga memori
      peta.set(kunci, { mulai: sekarang, n: 1 });
      return true;
    }
    isi.n += 1;
    return isi.n <= batas;
  };
}

/**
 * Buat relayer.
 * @param k.hulu        array fungsi (payload) => respons JSON-RPC, dicoba berurutan kalau gagal jaringan
 * @param k.kunci       { 'SPPG-CB-007': '0x…', … } kunci privat akun petugas demo
 * @param k.kontrak     alamat kontrak MBGChain
 * @param k.abi         ABI kontrak (untuk allowlist selector)
 * @param k.chainId     chainId yang diharapkan (relayer menolak jalan kalau hulu beda jaringan)
 * @param k.adminAlamat alamat admin (opsional): ditolak dengan pesan "baca-saja", bukan "bukan akun demo"
 */
export function buatRelayer({
  hulu, kunci, kontrak, abi, chainId, adminAlamat,
  gasMaks = 3_000_000n, saldoMin = parseEther('0.00002'),
  batasBaca = 1200, batasTx = 40, jendelaMs = 60_000,
  kodeDemo = '', log = (data) => console.log(JSON.stringify(data)),
}) {
  if (!hulu?.length) throw new Error('Relayer butuh minimal satu RPC hulu.');
  const akun = new Map();
  for (const [id, k] of Object.entries(kunci || {})) {
    const a = privateKeyToAccount(k.startsWith('0x') ? k : `0x${k}`);
    akun.set(a.address.toLowerCase(), { id, a });
  }
  if (!akun.size) throw new Error('Relayer butuh kunci akun demo (AKUN_DEMO_KEYS).');
  const alamatKontrak = getAddress(kontrak).toLowerCase();
  const selector = new Set(abi
    .filter((x) => x.type === 'function' && x.stateMutability !== 'view' && x.stateMutability !== 'pure')
    .map((x) => toFunctionSelector(x)));
  const admin = adminAlamat ? adminAlamat.toLowerCase() : '';
  const bolehBaca = pembatas(batasBaca, jendelaMs);
  const bolehTx = pembatas(batasTx, jendelaMs);
  let chainTerperiksa = false;
  // Pengiriman per akun dibuat berurutan di instance ini, dan nonce terakhir yang dikirim diingat sebentar: RPC publik
  // bisa belum melihat transaksi yang baru kita kirim, sehingga dua HP dengan akun sama bisa mendapat nonce yang sama.
  const antrean = new Map();
  const terakhirDikirim = new Map(); // alamat → { nonce, waktu }
  const berurutan = (kunci, fn) => {
    const jalan = (antrean.get(kunci) || Promise.resolve()).then(fn, fn);
    antrean.set(kunci, jalan.catch(() => {}));
    return jalan;
  };

  /**
   * Teruskan ke hulu; coba hulu berikutnya kalau jaringan/HTTP gagal atau node tidak menyimpan data lama yang diminta.
   * Error lain dari node (mis. revert) dikembalikan apa adanya.
   */
  // Hulu yang baru menolak suatu metode karena batas paket / data dipangkas dilewati sementara untuk metode itu, supaya
  // ratusan potongan eth_getLogs tidak masing-masing mencoba dulu ke node yang pasti menolak.
  const dilewati = new Map(); // `${indeks hulu}:${metode}` → waktu boleh dicoba lagi
  async function teruskan(method, params = []) {
    let terakhir;
    for (const [i, fn] of hulu.entries()) {
      const akhir = i === hulu.length - 1;
      if (!akhir && (dilewati.get(`${i}:${method}`) || 0) > Date.now()) continue;
      try {
        const r = await fn({ jsonrpc: '2.0', id: 1, method, params });
        if (r?.error && dataDipangkas(r.error) && !akhir) {
          dilewati.set(`${i}:${method}`, Date.now() + LEWATI_MS);
          terakhir = new Error(r.error.message);
          continue;
        }
        return r;
      } catch (e) {
        terakhir = e;
      }
    }
    throw new GalatRelayer('JaringanHulu', `RPC Sepolia sedang tidak bisa dihubungi (${terakhir?.message?.replace(/https?:\/\/\S+/g, '[rpc]') || 'tanpa jawaban'}). Coba lagi sebentar.`, -32603);
  }

  /** Teruskan dan ambil `result`; error node dilempar sebagai pesan node apa adanya. */
  async function hasil(method, params) {
    const r = await teruskan(method, params);
    if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code, data: r.error.data });
    return r.result;
  }

  async function pastikanChain() {
    if (chainTerperiksa) return;
    const id = Number(await hasil('eth_chainId', []));
    if (id !== Number(chainId)) throw new GalatRelayer('JaringanSalah', `RPC hulu adalah chainId ${id}, bukan ${chainId}.`, -32603);
    chainTerperiksa = true;
  }

  async function kirimTransaksi(tx = {}) {
    const dari = String(tx.from || '').toLowerCase();
    if (!akun.has(dari)) return kirimSatu(tx);
    return berurutan(dari, () => kirimSatu(tx));
  }

  async function kirimSatu(tx) {
    const dari = String(tx.from || '').toLowerCase();
    const pemilik = akun.get(dari);
    if (!pemilik) {
      if (dari && dari === admin) throw new GalatRelayer('AkunBacaSaja', 'Akun admin hanya bisa melihat data di demo testnet.', -32003);
      throw new GalatRelayer('BukanAkunDemo', 'Akun pengirim bukan akun demo.', -32003);
    }
    if (!tx.to) throw new GalatRelayer('DitolakRelayer', 'Deploy kontrak tidak diizinkan lewat demo.', -32003);
    if (String(tx.to).toLowerCase() !== alamatKontrak) throw new GalatRelayer('DitolakRelayer', 'Transaksi hanya boleh ke kontrak MBG-Chain.', -32003);
    if (tx.value && BigInt(tx.value) !== 0n) throw new GalatRelayer('DitolakRelayer', 'Transaksi demo tidak boleh mengirim ETH.', -32003);
    const data = tx.data || tx.input || '0x';
    if (!selector.has(data.slice(0, 10).toLowerCase())) throw new GalatRelayer('DitolakRelayer', 'Fungsi ini tidak ada di kontrak MBG-Chain.', -32003);

    await pastikanChain();
    const permintaan = { from: pemilik.a.address, to: getAddress(tx.to), data, value: '0x0' };
    const [saldo, noncePending, gasPerkiraan, blok, tip] = await Promise.all([
      hasil('eth_getBalance', [pemilik.a.address, 'latest']).then(BigInt),
      hasil('eth_getTransactionCount', [pemilik.a.address, 'pending']).then(BigInt),
      tx.gas ? BigInt(tx.gas) : hasil('eth_estimateGas', [permintaan]).then((g) => (BigInt(g) * 12n) / 10n),
      hasil('eth_getBlockByNumber', ['latest', false]),
      hasil('eth_maxPriorityFeePerGas', []).then(BigInt).catch(() => 1_000_000n),
    ]);
    // Nonce dari klien dipakai apa adanya, KECUALI sudah dipakai transaksi lain (mis. teman yang login dengan akun yang
    // sama di HP lain dan transaksinya masih antre). Kalau tetap ditandatangani, transaksi ini bisa MENGGANTIKAN
    // transaksi orang lain itu. Maka ditolak dengan pesan ala node ("nonce too low"); klien menunggu transaksi itu
    // masuk blok lalu memeriksa ulang (lihat _kirim di client/mbgchain.js).
    const ingat = terakhirDikirim.get(dari);
    const nonceBerikut = ingat && Date.now() - ingat.waktu < 120_000 && ingat.nonce + 1n > noncePending ? ingat.nonce + 1n : noncePending;
    const adaNonce = tx.nonce !== undefined && tx.nonce !== null;
    const nonce = adaNonce ? BigInt(tx.nonce) : nonceBerikut;
    if (nonce < nonceBerikut) {
      throw Object.assign(new Error(`nonce too low: next nonce ${nonceBerikut}, tx nonce ${nonce}`), { code: -32000 });
    }
    if (saldo < saldoMin) throw new GalatRelayer('SaldoDemoHabis', `Saldo akun demo ${pemilik.id} habis. Hubungi tim MBG-Chain untuk diisi ulang.`, -32001);
    const gas = gasPerkiraan > gasMaks ? gasMaks : gasPerkiraan;
    const baseFee = BigInt(blok?.baseFeePerGas || 0);
    const maxFeePerGas = baseFee * 2n + tip;
    if (saldo < gas * maxFeePerGas) throw new GalatRelayer('SaldoDemoHabis', `Saldo akun demo ${pemilik.id} tidak cukup untuk biaya transaksi. Hubungi tim MBG-Chain untuk diisi ulang.`, -32001);

    const mentah = await pemilik.a.signTransaction({
      type: 'eip1559', chainId: Number(chainId), nonce: Number(nonce), to: getAddress(tx.to), data, value: 0n,
      gas, maxFeePerGas, maxPriorityFeePerGas: tip,
    });
    const hash = await hasil('eth_sendRawTransaction', [mentah]);
    terakhirDikirim.set(dari, { nonce, waktu: Date.now() });
    return { hash, akun: pemilik.id };
  }

  /** Proses satu permintaan JSON-RPC. Selalu mengembalikan objek respons (tidak melempar). */
  async function prosesSatu(req, { ip = 'lokal' } = {}) {
    const id = req?.id ?? null;
    const mulai = Date.now();
    const jawab = (isi) => ({ jsonrpc: '2.0', id, ...isi });
    const catat = (status, tambahan = {}) => log({ relayer: req?.method, ip, status, ms: Date.now() - mulai, ...tambahan });
    try {
      if (!req || typeof req.method !== 'string') return jawab({ error: { code: -32600, message: 'Permintaan JSON-RPC tidak valid.' } });
      const { method, params = [] } = req;
      if (method === 'eth_sendTransaction') {
        if (!bolehTx(ip)) throw new GalatRelayer('TerlaluBanyakPermintaan', 'Terlalu banyak transaksi dari jaringan Anda. Tunggu satu menit lalu coba lagi.', -32005);
        const { hash, akun: idAkun } = await kirimTransaksi(params[0]);
        catat('ok', { akun: idAkun, tx: hash });
        return jawab({ result: hash });
      }
      if (!bolehBaca(ip)) throw new GalatRelayer('TerlaluBanyakPermintaan', 'Terlalu banyak permintaan dari jaringan Anda. Tunggu satu menit lalu coba lagi.', -32005);
      if (method === 'eth_accounts' || method === 'eth_requestAccounts') {
        return jawab({ result: [...akun.values()].map((x) => x.a.address) });
      }
      if (!METODE_BACA.has(method)) throw new GalatRelayer('MetodeDilarang', `Metode ${method} tidak diizinkan di demo.`, -32601);
      const r = await teruskan(method, params);
      return jawab(r.error ? { error: r.error } : { result: r.result });
    } catch (e) {
      const pesan = String(e.message || e).replace(/https?:\/\/\S+/g, '[rpc]'); // URL hulu bisa berisi API key
      catat('gagal', { pesan: pesan.slice(0, 160) });
      return jawab({ error: { code: e.code ?? -32000, message: pesan, ...(e.data !== undefined ? { data: e.data } : {}) } });
    }
  }

  /** Proses body JSON-RPC (objek atau array batch). */
  async function proses(body, konteks) {
    if (Array.isArray(body)) {
      if (body.length > BATAS_BATCH) return { jsonrpc: '2.0', id: null, error: { code: -32600, message: `Batch maksimal ${BATAS_BATCH} permintaan.` } };
      return Promise.all(body.map((r) => prosesSatu(r, konteks)));
    }
    return prosesSatu(body, konteks);
  }

  /** Handler Web Standard (Vercel Function `fetch`, juga middleware Vite lewat adaptor). */
  async function tangani(request) {
    const json = (isi, status = 200) => new Response(JSON.stringify(isi), {
      status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
    if (request.method === 'GET') {
      return json({ layanan: 'Relayer demo MBG-Chain', chainId: Number(chainId), kontrak: getAddress(kontrak), akunDemo: akun.size, kodeDemo: Boolean(kodeDemo) });
    }
    if (request.method !== 'POST') return json({ error: 'Gunakan POST JSON-RPC.' }, 405);
    if (kodeDemo && request.headers.get('x-demo-kode') !== kodeDemo) {
      return json({ jsonrpc: '2.0', id: null, error: { code: -32002, message: '[KodeDemoSalah] Kode akses demo salah atau belum diisi.' } }, 401);
    }
    const teks = await request.text();
    if (teks.length > BATAS_BODY) return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Permintaan terlalu besar.' } }, 413);
    let body;
    try {
      body = JSON.parse(teks);
    } catch {
      return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON tidak valid.' } }, 400);
    }
    const ip = (request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'lokal').split(',')[0].trim();
    return json(await proses(body, { ip }));
  }

  return { proses, tangani, alamatAkun: [...akun.values()].map((x) => x.a.address) };
}

/**
 * Relayer dari environment variables (Vercel atau .env lokal). Kontrak dan ABI dibaca dari
 * frontend/public/kontrak-sepolia.json (file publik yang sama dengan frontend); MBG_KONTRAK boleh menimpanya.
 */
export function relayerDariEnv(env = process.env) {
  const require = createRequire(import.meta.url);
  const kontrak = require('../frontend/public/kontrak-sepolia.json');
  let kunci;
  try {
    kunci = JSON.parse(env.AKUN_DEMO_KEYS || '{}');
  } catch {
    throw new Error('AKUN_DEMO_KEYS bukan JSON yang valid.');
  }
  const url = [env.SEPOLIA_RPC_URL, env.SEPOLIA_RPC_CADANGAN || RPC_CADANGAN_BAWAAN, ...RPC_ARSIP_BAWAAN].filter(Boolean);
  const angka = (nama, bawaan) => (env[nama] ? Number(env[nama]) : bawaan);
  let adminAlamat = '';
  try { adminAlamat = require('../frontend/public/akun-demo-sepolia.json').admin?.akun || ''; } catch { /* belum di-seed */ }
  return buatRelayer({
    hulu: [...new Set(url)].map((u) => huluHttp(u)),
    kunci,
    kontrak: env.MBG_KONTRAK || kontrak.address,
    abi: kontrak.abi,
    chainId: kontrak.chainId,
    adminAlamat,
    gasMaks: BigInt(angka('GAS_MAKS', 3_000_000)),
    saldoMin: env.SALDO_MIN ? parseEther(env.SALDO_MIN) : undefined,
    batasBaca: angka('RATE_BACA_PER_MENIT', 1200),
    batasTx: angka('RATE_TX_PER_MENIT', 40),
    kodeDemo: env.DEMO_KODE || '',
  });
}

export { huluHttp };
