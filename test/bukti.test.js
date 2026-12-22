// Unit test layanan foto bukti (server/bukti.js): foto di database, hash-nya yang dicatat di blockchain.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buatLayananBukti, hashFoto, penyimpananMemori, penyimpananSupabase, tipeGambar } from '../server/bukti.js';
import { penyimpananDisk } from '../server/bukti-disk.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FOTO = new Uint8Array(fs.readFileSync(path.join(ROOT, 'frontend/public/contoh-foto/masak.jpg')));
const KONTRAK = '0x4401f6e6bAEe3051124441300e12bDF587a1568c';
const KONTRAK_LAIN = '0x000000000000000000000000000000000000bEEF';
const AKUN = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';

const unggah = (l, bytes, q = {}) => l.tangani(new Request(`http://uji/api/bukti?${new URLSearchParams({ batch: '3', tahap: 'masak', akun: AKUN, ...q })}`, {
  method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: bytes,
}));
const ambil = (l, q) => l.tangani(new Request(`http://uji/api/bukti?${new URLSearchParams(q)}`));

describe('Foto bukti lapangan (server/bukti.js)', function () {
  it('mengenali gambar dari isi berkas, bukan dari Content-Type', function () {
    assert.equal(tipeGambar(FOTO), 'image/jpeg');
    assert.equal(tipeGambar(new TextEncoder().encode('<svg onload=alert(1)>')), null);
  });

  it('unggah → hash dihitung server, daftar per batch, berkas bisa diunduh dan hash-nya cocok', async function () {
    const l = buatLayananBukti({ penyimpanan: penyimpananMemori(), kontrak: KONTRAK, chainId: 11155111 });
    const r = await unggah(l, FOTO);
    assert.equal(r.status, 201);
    const hasil = await r.json();
    assert.equal(hasil.hash, hashFoto(FOTO));
    assert.match(hasil.hash, /^0x[0-9a-f]{64}$/, 'format bytes32 yang sama dengan kontrak');

    const daftar = await (await ambil(l, { batch: '3' })).json();
    assert.deepEqual(daftar.foto.map((f) => [f.tahap, f.hash, f.akun]), [['masak', hasil.hash, AKUN]]);
    assert.deepEqual((await (await ambil(l, { batch: '4' })).json()).foto, []);

    const berkas = await ambil(l, { berkas: hasil.hash });
    assert.equal(berkas.headers.get('content-type'), 'image/jpeg');
    assert.equal(hashFoto(new Uint8Array(await berkas.arrayBuffer())), hasil.hash);
    assert.equal((await ambil(l, { berkas: `0x${'1'.repeat(64)}` })).status, 404);
  });

  it('unggah ulang foto yang sama tidak membuat baris ganda (aman untuk "Coba lagi")', async function () {
    const l = buatLayananBukti({ penyimpanan: penyimpananMemori(), kontrak: KONTRAK });
    await unggah(l, FOTO);
    await unggah(l, FOTO);
    assert.equal((await l.daftar(3)).length, 1);
  });

  it('menolak isian yang tidak sah', async function () {
    const l = buatLayananBukti({ penyimpanan: penyimpananMemori(), kontrak: KONTRAK, ukuranMaks: 50_000 });
    const kasus = [
      [new TextEncoder().encode('bukan foto'), {}, 415, /BukanFoto/],
      [FOTO, { tahap: 'sajikan' }, 400, /TahapTidakValid/],
      [FOTO, { batch: '0' }, 400, /BatchTidakValid/],
      [FOTO, { akun: 'rina' }, 400, /AkunTidakValid/],
      [new Uint8Array([0xff, 0xd8, 0xff, ...new Uint8Array(60_000)]), {}, 413, /FotoTerlaluBesar/],
    ];
    for (const [bytes, q, status, pola] of kasus) {
      const r = await unggah(l, bytes, q);
      assert.equal(r.status, status, JSON.stringify(q));
      assert.match((await r.json()).error, pola);
    }
    assert.equal((await ambil(l, { berkas: '../../etc/passwd' })).status, 400);
  });

  it('foto dipisah per alamat kontrak: deploy ulang tidak mencampur data', async function () {
    const penyimpanan = penyimpananMemori();
    await unggah(buatLayananBukti({ penyimpanan, kontrak: KONTRAK }), FOTO);
    const baru = buatLayananBukti({ penyimpanan, kontrak: KONTRAK_LAIN });
    assert.deepEqual(await baru.daftar(3), []);
    assert.equal(await baru.berkas(hashFoto(FOTO)), null);
  });

  it('DEMO_KODE dan rate limit melindungi unggahan', async function () {
    const l = buatLayananBukti({ penyimpanan: penyimpananMemori(), kontrak: KONTRAK, kodeDemo: 'kelas1', batasUnggah: 1 });
    assert.equal((await unggah(l, FOTO)).status, 401);
    const dengan = (bytes) => l.tangani(new Request(`http://uji/api/bukti?batch=3&tahap=masak&akun=${AKUN}`, {
      method: 'POST', headers: { 'x-demo-kode': 'kelas1' }, body: bytes,
    }));
    assert.equal((await dengan(FOTO)).status, 201);
    assert.equal((await dengan(FOTO)).status, 429);
  });

  it('penyimpanan disk (mode lokal) menyimpan berkas + indeks dan menolak path keluar folder', async function () {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mbg-bukti-'));
    try {
      const disk = penyimpananDisk(folder);
      const l = buatLayananBukti({ penyimpanan: disk, kontrak: KONTRAK, chainId: 1337 });
      const { hash } = await l.unggah({ bytes: FOTO, batch: 2, tahap: 'tolak', akun: AKUN });
      assert.ok(fs.existsSync(path.join(folder, 'indeks.json')));
      const ulang = buatLayananBukti({ penyimpanan: penyimpananDisk(folder), kontrak: KONTRAK, chainId: 1337 }); // proses baru
      assert.equal((await ulang.daftar(2))[0].hash, hash);
      assert.equal(hashFoto((await ulang.berkas(hash)).bytes), hash);
      await assert.rejects(disk.ambilBerkas('../../rahasia.txt'), /Path berkas tidak valid/);
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });

  it('adaptor Supabase memanggil Storage + PostgREST dengan kunci hanya di header', async function () {
    const panggilan = [];
    const palsu = async (url, init = {}) => {
      panggilan.push({ url, init });
      if (url.includes('/storage/v1/object/') && init.method === 'POST') return new Response('{}', { status: 200 });
      if (url.includes('/rest/v1/bukti_foto') && init.method === 'POST') {
        const b = JSON.parse(init.body);
        return Response.json([{ ...b, dibuat_pada: '2026-12-22T00:00:00Z' }], { status: 201 });
      }
      return new Response('tidak diharapkan', { status: 500 });
    };
    const s = penyimpananSupabase({ url: 'https://abc.supabase.co/', kunci: 'sb_secret_uji', fetch: palsu });
    const l = buatLayananBukti({ penyimpanan: s, kontrak: KONTRAK, chainId: 11155111 });
    const hasil = await l.unggah({ bytes: FOTO, batch: 5, tahap: 'masak', akun: AKUN });
    assert.equal(hasil.hash, hashFoto(FOTO));
    const [simpan, baris] = panggilan;
    assert.equal(simpan.url, `https://abc.supabase.co/storage/v1/object/bukti-foto/11155111/${KONTRAK.toLowerCase()}/${hasil.hash.slice(2)}.jpg`);
    assert.equal(simpan.init.headers.apikey, 'sb_secret_uji');
    assert.equal(simpan.init.headers.authorization, undefined, 'kunci baru (sb_secret_) tidak dikirim sebagai Bearer');
    assert.match(baris.url, /on_conflict=kontrak,batch_id,tahap,hash/);
    assert.ok(panggilan.every((p) => !p.url.includes('sb_secret')), 'kunci tidak pernah masuk URL');

    const jwt = penyimpananSupabase({ url: 'https://abc.supabase.co', kunci: 'eyJ.lama', fetch: palsu });
    await jwt.simpanBerkas('x/y.jpg', FOTO, 'image/jpeg');
    assert.equal(panggilan.at(-1).init.headers.authorization, 'Bearer eyJ.lama');
  });

  it('galat database tidak membocorkan URL/kunci ke pengguna', async function () {
    const s = penyimpananSupabase({ url: 'https://abc.supabase.co', kunci: 'sb_secret_uji', fetch: async () => { throw new Error('connect ECONNREFUSED https://abc.supabase.co'); } });
    const l = buatLayananBukti({ penyimpanan: s, kontrak: KONTRAK });
    const r = await unggah(l, FOTO);
    assert.equal(r.status, 500);
    const { error } = await r.json();
    assert.match(error, /\[PenyimpananGagal\]/);
    assert.doesNotMatch(error, /supabase|sb_secret/);
  });
});
