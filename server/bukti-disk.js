// Penyimpanan foto bukti untuk mode lokal (Hardhat + Vite): berkas foto dan indeks JSON di satu folder di laptop.
// Bawaan deployments/bukti/ (diabaikan git). Script seed mengosongkannya karena chain lokal selalu dimulai dari nol.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const FOLDER_BUKTI_BAWAAN = fileURLToPath(new URL('../deployments/bukti', import.meta.url));
export const folderBukti = (env = process.env) => path.resolve(env.BUKTI_FOLDER || FOLDER_BUKTI_BAWAAN);

export function penyimpananDisk(folder = folderBukti()) {
  const indeks = path.join(folder, 'indeks.json');
  const baca = () => {
    try { return JSON.parse(fs.readFileSync(indeks, 'utf8')); } catch { return []; }
  };
  const tulis = (baris) => {
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(indeks, `${JSON.stringify(baris, null, 2)}\n`);
  };
  const lokasi = (p) => {
    const hasil = path.resolve(folder, p);
    if (!hasil.startsWith(path.resolve(folder) + path.sep)) throw new Error('Path berkas tidak valid.');
    return hasil;
  };
  return {
    jenis: 'disk',
    async simpanBerkas(p, bytes) {
      const f = lokasi(p);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, bytes);
    },
    async ambilBerkas(p) {
      const f = lokasi(p);
      if (!fs.existsSync(f)) return null;
      const ext = path.extname(f).slice(1);
      return { bytes: new Uint8Array(fs.readFileSync(f)), tipe: { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[ext] || 'application/octet-stream' };
    },
    async tambahBaris(r) {
      const semua = baca();
      const ada = semua.find((x) => x.kontrak === r.kontrak && x.batch === r.batch && x.tahap === r.tahap && x.hash === r.hash);
      if (ada) return ada;
      semua.push(r);
      tulis(semua);
      return r;
    },
    async daftar({ kontrak, batch }) { return baca().filter((x) => x.kontrak === kontrak && x.batch === batch); },
    async cariHash({ kontrak, hash }) { return baca().find((x) => x.kontrak === kontrak && x.hash === hash) || null; },
  };
}

/** Hapus semua foto lokal (dipanggil seed: chain baru = data baru). */
export function kosongkanBuktiLokal(folder = folderBukti()) {
  fs.rmSync(folder, { recursive: true, force: true });
}
