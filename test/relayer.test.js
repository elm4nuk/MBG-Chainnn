// Relayer demo testnet (server/relayer.js), diuji dengan Hardhat in-process sebagai "RPC Sepolia" supaya tidak
// menghabiskan Sepolia ETH. Yang diuji: semua penolakan keamanan, transaksi valid ditandatangani server, error
// kontrak dan error relayer sampai ke klien dalam bentuk yang bisa diterjemahkan, dan kunci tidak pernah bocor.
import assert from 'node:assert/strict';
import { network } from 'hardhat';
import { createPublicClient, createWalletClient, custom, encodeDeployData, encodeFunctionData, getAddress, parseEther } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { kompilasi } from '../scripts/compile.js';
import { MBGChainClient, KesalahanMBG, argumenDeploy } from '../client/mbgchain.js';
import { PETUGAS_DEMO } from '../client/skenario-demo.js';
import { isiDataTestnet } from '../client/skenario-testnet.js';
import { buatRelayer } from '../server/relayer.js';

describe('Relayer demo testnet', function () {
  let provider, publik, artefak, alamat, adminNode, kunci, chainId, relayer;
  const catatan = [];

  /** Hardhat sebagai RPC hulu: jawaban dibentuk seperti respons JSON-RPC HTTP (termasuk error revert). */
  const huluHardhat = async (p) => {
    try {
      return { jsonrpc: '2.0', id: p.id, result: await provider.request({ method: p.method, params: p.params }) };
    } catch (e) {
      return { jsonrpc: '2.0', id: p.id, error: { code: e.code ?? -32000, message: e.message, ...(e.data !== undefined ? { data: e.data } : {}) } };
    }
  };
  const buat = (opsi = {}) => buatRelayer({
    hulu: [huluHardhat], kunci, kontrak: alamat, abi: artefak.abi, chainId, adminAlamat: adminNode,
    log: (d) => catatan.push(d), ...opsi,
  });
  /** Satu panggilan JSON-RPC lewat relayer. */
  const rpc = (method, params = [], r = relayer) => r.proses({ jsonrpc: '2.0', id: 7, method, params }, { ip: '10.0.0.1' });
  const akunDemo = (id) => privateKeyToAccount(kunci[id]).address;
  const kirim = (tx, r) => rpc('eth_sendTransaction', [tx], r);
  const dataBatch = (fn, args) => encodeFunctionData({ abi: artefak.abi, functionName: fn, args });
  /** Klien aplikasi yang memakai relayer, persis seperti browser di Vercel. */
  const klienLewat = (r = relayer) => MBGChainClient.hubungkan(
    { request: async ({ method, params }) => {
      const j = await r.proses({ jsonrpc: '2.0', id: 1, method, params }, { ip: '10.0.0.2' });
      if (j.error) throw Object.assign(new Error(j.error.message), { code: j.error.code, data: j.error.data });
      return j.result;
    } },
    { address: alamat, abi: artefak.abi },
  );

  before(async function () {
    artefak = kompilasi();
    ({ provider } = await network.connect('uji'));
    const transport = custom(provider, { retryCount: 0 });
    publik = createPublicClient({ transport, pollingInterval: 50 });
    const dompet = createWalletClient({ transport });
    adminNode = getAddress((await dompet.getAddresses())[0]);
    chainId = await publik.getChainId();

    // Kunci petugas demo baru (seperti testnet:akun), diberi saldo di Hardhat.
    kunci = Object.fromEntries(PETUGAS_DEMO.map((p) => [p.id, generatePrivateKey()]));
    for (const k of Object.values(kunci)) {
      await provider.request({ method: 'hardhat_setBalance', params: [privateKeyToAccount(k).address, '0xDE0B6B3A7640000'] });
    }
    const args = argumenDeploy({ batasKonsumsi: 20 * 60, ambangPeringatan: 5 * 60 });
    const gas = await publik.estimateGas({ account: adminNode, data: encodeDeployData({ abi: artefak.abi, bytecode: artefak.bytecode, args }) });
    const hash = await dompet.deployContract({ abi: artefak.abi, bytecode: artefak.bytecode, args, account: adminNode, gas: (gas * 12n) / 10n, chain: null });
    alamat = (await publik.waitForTransactionReceipt({ hash })).contractAddress;
    // Seed: admin = akun node (seperti deployer), petugas = akun berkunci (seperti Sepolia).
    const petugas = Object.fromEntries(Object.entries(kunci).map(([id, k]) => [id, privateKeyToAccount(k)]));
    await isiDataTestnet({ publik, dompet, alamat, abi: artefak.abi, akun: { admin: adminNode, petugas } });
    relayer = buat();
  });

  it('eth_accounts mengembalikan 7 akun petugas demo (tanpa admin)', async function () {
    const r = await rpc('eth_accounts');
    assert.equal(r.result.length, 7);
    assert.ok(r.result.includes(akunDemo('SPPG-CB-007')));
    assert.ok(!r.result.includes(adminNode));
  });

  it('metode baca diteruskan, metode lain ditolak', async function () {
    assert.equal(Number((await rpc('eth_chainId')).result), chainId);
    assert.ok((await rpc('eth_getCode', [alamat, 'latest'])).result.length > 10);
    for (const m of ['eth_sign', 'personal_sign', 'eth_signTransaction', 'hardhat_setBalance', 'evm_increaseTime', 'eth_sendRawTransaction', 'debug_traceTransaction']) {
      const r = await rpc(m, []);
      assert.equal(r.error?.code, -32601, m);
      assert.match(r.error.message, /\[MetodeDilarang\]/);
    }
  });

  it('menolak transaksi yang melanggar aturan relayer', async function () {
    const dari = akunDemo('SPPG-CB-007');
    const data = dataBatch('catatSelesaiMasak', [6n, `0x${'ab'.repeat(32)}`]);
    const kasus = [
      [{ from: dari, to: adminNode, data }, /hanya boleh ke kontrak/],
      [{ from: dari, to: alamat, data, value: '0x1' }, /tidak boleh mengirim ETH/],
      [{ from: dari, to: alamat, data: '0xdeadbeef' }, /tidak ada di kontrak/],
      [{ from: dari, to: alamat, data: dataBatch('lihatBatch', [1n]) }, /tidak ada di kontrak/], // fungsi baca bukan transaksi
      [{ from: dari, data: artefak.bytecode }, /Deploy kontrak tidak diizinkan/],
      [{ from: '0x000000000000000000000000000000000000dEaD', to: alamat, data }, /\[BukanAkunDemo\]/],
      [{ from: adminNode, to: alamat, data: dataBatch('daftarkanOrganisasi', [1, 'Dapur Palsu']) }, /\[AkunBacaSaja\]/],
    ];
    const blokAwal = await publik.getBlockNumber();
    for (const [tx, pola] of kasus) {
      const r = await kirim(tx);
      assert.ok(r.error, JSON.stringify(tx).slice(0, 80));
      assert.match(r.error.message, pola);
    }
    assert.equal(await publik.getBlockNumber(), blokAwal, 'tidak ada transaksi yang masuk blok');
  });

  it('transaksi valid ditandatangani server atas nama akun demo, lewat klien aplikasi', async function () {
    const klien = klienLewat();
    await klien.masuk(akunDemo('SPPG-CB-007'));
    const bukti = await klien.catatSelesaiMasak(6, `0x${'ab'.repeat(32)}`); // B-0006 berstatus Terdaftar setelah seed
    assert.equal(getAddress(bukti.dari), akunDemo('SPPG-CB-007'));
    const tx = await publik.getTransaction({ hash: bukti.txHash });
    assert.equal(getAddress(tx.from), akunDemo('SPPG-CB-007'));
    assert.equal(tx.type, 'eip1559');
    assert.equal((await klien.batch(6)).statusTeks, 'Selesai masak');

    const baru = await klien.daftarkanBatch(3, 'Nasi, sayur asem, tempe goreng, jeruk', 100);
    assert.ok(baru.event.BatchDidaftarkan.id > 7);
  });

  it('penolakan kontrak sampai ke klien sebagai pesan yang bisa dibaca', async function () {
    const klien = klienLewat();
    await klien.masuk(akunDemo('KUR-MLC-012'));
    await assert.rejects(klien.ambilBatch(1), (e) => e instanceof KesalahanMBG && e.kode === 'StatusTidakSesuai');
  });

  it('memakai nonce dari klien apa adanya; nonce bentrok diteruskan sebagai error nonce', async function () {
    const dari = akunDemo('SPPG-PG-003');
    const nonce = await publik.getTransactionCount({ address: dari });
    const r1 = await kirim({ from: dari, to: alamat, data: dataBatch('daftarkanBatch', [4, 'Uji nonce', 10]), nonce: `0x${nonce.toString(16)}` });
    assert.ok(r1.result, r1.error?.message);
    assert.equal((await publik.getTransaction({ hash: r1.result })).nonce, nonce);
    const r2 = await kirim({ from: dari, to: alamat, data: dataBatch('daftarkanBatch', [4, 'Uji nonce 2', 10]), nonce: `0x${nonce.toString(16)}` });
    assert.match(r2.error?.message || '', /nonce/i);
  });

  it('menolak nonce yang sudah dipakai transaksi lain (tidak pernah menggantikan transaksi orang lain)', async function () {
    const dari = akunDemo('SPPG-PG-003');
    const n = await publik.getTransactionCount({ address: dari });
    await provider.request({ method: 'evm_setAutomine', params: [false] }); // transaksi pertama "masih antre"
    try {
      const r1 = await kirim({ from: dari, to: alamat, data: dataBatch('daftarkanBatch', [4, 'HP pertama', 10]), nonce: `0x${n.toString(16)}`, gas: '0x200000' });
      assert.ok(r1.result, r1.error?.message);
      const r2 = await kirim({ from: dari, to: alamat, data: dataBatch('daftarkanBatch', [4, 'HP kedua', 10]), nonce: `0x${n.toString(16)}`, gas: '0x200000' });
      assert.match(r2.error?.message || '', /nonce too low/);
    } finally {
      await provider.request({ method: 'evm_setAutomine', params: [true] });
      await provider.request({ method: 'evm_mine', params: [] });
    }
  });

  it('relayer mengingat nonce yang baru dikirim walau RPC belum melihatnya (RPC tertinggal)', async function () {
    const dari = akunDemo('KUR-MLC-015');
    // RPC hulu "tertinggal": eth_getTransactionCount pending selalu menjawab nonce lama.
    const n = await publik.getTransactionCount({ address: dari });
    const tertinggal = async (p) => (p.method === 'eth_getTransactionCount' ? { jsonrpc: '2.0', id: p.id, result: `0x${n.toString(16)}` } : huluHardhat(p));
    const r = buat({ hulu: [tertinggal] });
    await provider.request({ method: 'evm_setAutomine', params: [false] });
    try {
      const data = dataBatch('laporkanInsiden', [1n, 'uji', `0x${'ab'.repeat(32)}`]);
      const [a, b] = await Promise.all([
        kirim({ from: dari, to: alamat, data, nonce: `0x${n.toString(16)}`, gas: '0x100000' }, r),
        kirim({ from: dari, to: alamat, data, nonce: `0x${n.toString(16)}`, gas: '0x100000' }, r),
      ]);
      const hasil = [a, b].map((x) => (x.result ? 'ok' : x.error.message));
      assert.equal(hasil.filter((x) => x === 'ok').length, 1, JSON.stringify(hasil));
      assert.ok(hasil.some((x) => /nonce too low/.test(x)), JSON.stringify(hasil));
    } finally {
      await provider.request({ method: 'evm_setAutomine', params: [true] });
      await provider.request({ method: 'evm_mine', params: [] });
    }
  });

  it('dua HP dengan akun yang sama mencatat bersamaan: keduanya tercatat, tidak ada yang tertimpa', async function () {
    const a = klienLewat();
    const b = klienLewat();
    await a.masuk(akunDemo('SPPG-CB-007'));
    await b.masuk(akunDemo('SPPG-CB-007'));
    await provider.request({ method: 'evm_setAutomine', params: [false] });
    const tambang = setInterval(() => provider.request({ method: 'evm_mine', params: [] }).catch(() => {}), 400);
    try {
      const [x, y] = await Promise.all([
        a.daftarkanBatch(3, 'Menu dari HP A', 11),
        b.daftarkanBatch(3, 'Menu dari HP B', 12),
      ]);
      assert.notEqual(x.txHash, y.txHash);
      const menu = await Promise.all([x, y].map((t) => a.batch(t.event.BatchDidaftarkan.id).then((bt) => bt.menu)));
      assert.deepEqual(menu.sort(), ['Menu dari HP A', 'Menu dari HP B']);
    } finally {
      clearInterval(tambang);
      await provider.request({ method: 'evm_setAutomine', params: [true] });
    }
  });

  it('saldo akun habis → pesan ramah, klien menerjemahkan jadi SaldoDemoHabis', async function () {
    const id = 'PKM-CKG-002';
    await provider.request({ method: 'hardhat_setBalance', params: [akunDemo(id), '0x0'] });
    const klien = klienLewat();
    await klien.masuk(akunDemo(id));
    await assert.rejects(klien.laporkanInsiden(1, 'Uji saldo', null), (e) => {
      assert.equal(e.kode, 'SaldoDemoHabis');
      assert.match(e.message, /Saldo akun demo PKM-CKG-002 habis/);
      return true;
    });
    await provider.request({ method: 'hardhat_setBalance', params: [akunDemo(id), '0xDE0B6B3A7640000'] });
  });

  it('rate limit per IP untuk baca dan transaksi', async function () {
    const r = buat({ batasBaca: 3, batasTx: 1 });
    for (let i = 0; i < 3; i++) assert.ok((await rpc('eth_blockNumber', [], r)).result);
    assert.match((await rpc('eth_blockNumber', [], r)).error.message, /\[TerlaluBanyakPermintaan\]/);
    // IP lain tidak ikut terblokir
    assert.ok((await r.proses({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber' }, { ip: '10.9.9.9' })).result);
    const tx = { from: akunDemo('SPPG-CB-007'), to: alamat, data: '0xdeadbeef' };
    await kirim(tx, r);
    assert.match((await kirim(tx, r)).error.message, /\[TerlaluBanyakPermintaan\]/);
  });

  it('memakai RPC cadangan kalau RPC utama gagal', async function () {
    const r = buat({ hulu: [async () => { throw new Error('fetch failed https://rahasia.example/v2/KEY'); }, huluHardhat] });
    assert.equal(Number((await rpc('eth_chainId', [], r)).result), chainId);
    const semuaGagal = buat({ hulu: [async () => { throw new Error('fetch failed https://rahasia.example/v2/KEY'); }] });
    const g = await rpc('eth_blockNumber', [], semuaGagal);
    assert.match(g.error.message, /\[JaringanHulu\]/);
    assert.ok(!g.error.message.includes('rahasia.example'), 'URL hulu (bisa berisi API key) tidak bocor');
  });

  it('node yang sudah memangkas log lama dilewati, hulu berikutnya yang menjawab', async function () {
    const dipangkas = async (p) => (p.method === 'eth_getLogs'
      ? { jsonrpc: '2.0', id: p.id, error: { code: 4444, message: 'pruned history unavailable' } } : huluHardhat(p));
    const r = buat({ hulu: [dipangkas, huluHardhat] });
    const j = await rpc('eth_getLogs', [{ address: alamat, fromBlock: '0x0', toBlock: 'latest' }], r);
    assert.ok(Array.isArray(j.result) && j.result.length > 0);
    assert.ok((await klienLewat(r).daftarPetugas()).length >= 7);
    const sendiri = await rpc('eth_getLogs', [{ address: alamat, fromBlock: '0x0', toBlock: 'latest' }], buat({ hulu: [dipangkas] }));
    assert.match(sendiri.error.message, /pruned/);
    await assert.rejects(klienLewat(buat({ hulu: [dipangkas] })).daftarPetugas(), (e) => e.kode === 'DataLama' && e.jenis === 'jaringan');
  });

  it('paket RPC yang membatasi rentang blok eth_getLogs dilewati, panggilan lain tetap ke RPC utama', async function () {
    let utama = 0;
    const terbatas = async (p) => {
      utama += 1;
      return p.method === 'eth_getLogs'
        ? { jsonrpc: '2.0', id: p.id, error: { code: -32600, message: 'Under the Free tier plan, you can make eth_getLogs requests with up to a 10 block range.' } }
        : huluHardhat(p);
    };
    const r = buat({ hulu: [terbatas, huluHardhat] });
    assert.ok((await rpc('eth_getLogs', [{ address: alamat, fromBlock: '0x0', toBlock: 'latest' }], r)).result.length > 0);
    const sebelum = utama;
    await rpc('eth_getLogs', [{ address: alamat, fromBlock: '0x0', toBlock: 'latest' }], r);
    assert.equal(utama, sebelum, 'eth_getLogs berikutnya langsung ke hulu lain');
    assert.equal(Number((await rpc('eth_chainId', [], r)).result), chainId);
    assert.equal(utama, sebelum + 1, 'eth_chainId tetap dijawab RPC utama');
  });

  it('handler HTTP: info GET tanpa rahasia, kode demo, JSON rusak, batch', async function () {
    const r = buat({ kodeDemo: 'kelas-dtsc' });
    const info = await (await r.tangani(new Request('http://x/rpc'))).json();
    assert.equal(info.akunDemo, 7);
    assert.equal(info.kodeDemo, true);
    const post = (body, headers = {}) => r.tangani(new Request('http://x/rpc', { method: 'POST', body, headers: { 'content-type': 'application/json', ...headers } }));
    const tanpaKode = await post(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId' }));
    assert.equal(tanpaKode.status, 401);
    assert.match((await tanpaKode.json()).error.message, /\[KodeDemoSalah\]/);
    const rusak = await post('{bukan json', { 'x-demo-kode': 'kelas-dtsc' });
    assert.equal(rusak.status, 400);
    const batch = await (await post(JSON.stringify([
      { jsonrpc: '2.0', id: 1, method: 'eth_chainId' }, { jsonrpc: '2.0', id: 2, method: 'eth_sign', params: [] },
    ]), { 'x-demo-kode': 'kelas-dtsc' })).json();
    assert.equal(Number(batch[0].result), chainId);
    assert.equal(batch[1].error.code, -32601);
  });

  it('kunci privat tidak pernah muncul di log maupun jawaban', async function () {
    const semua = JSON.stringify(catatan) + JSON.stringify(await rpc('eth_accounts'));
    for (const k of Object.values(kunci)) assert.ok(!semua.includes(k.slice(2)), 'kunci bocor');
    assert.ok(catatan.some((c) => c.status === 'ok' && c.tx), 'transaksi sukses tercatat di log');
  });

  it('menolak jalan kalau RPC hulu bukan jaringan yang diharapkan', async function () {
    const r = buat({ chainId: 11155111 });
    const g = await kirim({ from: akunDemo('SPPG-CB-007'), to: alamat, data: dataBatch('catatSelesaiMasak', [7n, `0x${'ab'.repeat(32)}`]) }, r);
    assert.match(g.error.message, /\[JaringanSalah\]/);
  });

  it('saldo minimum bisa diatur', async function () {
    const r = buat({ saldoMin: parseEther('1000') });
    const g = await kirim({ from: akunDemo('SPPG-PG-003'), to: alamat, data: dataBatch('catatSelesaiMasak', [7n, `0x${'ab'.repeat(32)}`]) }, r);
    assert.match(g.error.message, /\[SaldoDemoHabis\]/);
  });
});
