// Daftar riwayat batch dengan saringan (cari, status, periode, sekolah/dapur) dan halaman bertahap, supaya kartu tidak
// menumpuk. Dipakai dapur, kurir, dan PIC sekolah; logika saringannya di lib/riwayat.js.
import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useSesi } from '../lib/sesi.jsx';
import { PERIODE, SARINGAN_AWAL, STATUS_RIWAYAT, pilihanMitra, saringRiwayat } from '../lib/riwayat.js';
import { Ikon, ItemBatch, Kosong, useKelayakan } from './ui.jsx';

const PER_HALAMAN = 6;
// Saringan terakhir per akun dan halaman: tetap ada saat pengguna membuka detail batch lalu kembali.
const ingatan = new Map();

/**
 * @param data batch yang termasuk riwayat halaman ini  @param mitra 'sekolah' | 'dapur' (saringan pihak lain)
 * @param ke (b) => rute detail  @param meta (b) => keterangan kartu  @param berjalan tampilkan saringan "Berjalan"
 */
export default function DaftarRiwayat({ data, mitra, ke, meta, berjalan }) {
  const { profil, sekarang } = useSesi();
  const { pathname } = useLocation();
  const nilaiK = useKelayakan();
  const kunci = `${profil.akun}:${pathname}`;
  const [s, setS] = useState(() => ingatan.get(kunci) || { ...SARINGAN_AWAL, tampil: PER_HALAMAN });
  const atur = (baru) => { ingatan.set(kunci, baru); setS(baru); };
  const ubah = (isi) => atur({ ...s, ...isi, tampil: PER_HALAMAN }); // ganti saringan = mulai dari halaman pertama lagi

  const { hasil, jumlah } = saringRiwayat(data, s, sekarang(), mitra);
  const pihak = pilihanMitra(data, mitra);
  const terlihat = hasil.slice(0, s.tampil);
  const sisa = hasil.length - terlihat.length;
  const disaring = s.cari.trim() || s.status !== 'semua' || s.periode !== 'semua' || s.mitra;

  return (
    <>
      <div className="card saring" role="search" aria-label="Saring riwayat batch">
        <label className="search-field">
          <span className="sr-only">Cari batch</span><Ikon n="search" />
          <input type="search" value={s.cari} onChange={(e) => ubah({ cari: e.target.value })} placeholder={`Cari kode, menu, atau ${mitra}…`} />
        </label>
        <div className="seg" role="group" aria-label="Status batch">
          {STATUS_RIWAYAT.filter((x) => berjalan || x.kode !== 'jalan').map((x) => (
            <button key={x.kode} type="button" aria-pressed={s.status === x.kode} onClick={() => ubah({ status: x.kode })}>
              {x.teks} <span>{jumlah[x.kode]}</span>
            </button>
          ))}
        </div>
        <div className="saring-pilih">
          <label className="compact-field"><span>Periode</span>
            <select value={s.periode} onChange={(e) => ubah({ periode: e.target.value })}>
              {PERIODE.map((p) => <option key={p.kode} value={p.kode}>{p.teks}</option>)}
            </select>
          </label>
          {pihak.length > 1 && (
            <label className="compact-field"><span>{mitra === 'sekolah' ? 'Sekolah' : 'Dapur'}</span>
              <select value={s.mitra} onChange={(e) => ubah({ mitra: e.target.value })}>
                <option value="">Semua {mitra}</option>
                {pihak.map((o) => <option key={o.id} value={o.id}>{o.nama}</option>)}
              </select>
            </label>
          )}
        </div>
      </div>

      <div className="saring-info">
        <span role="status">{hasil.length ? `Menampilkan ${terlihat.length} dari ${hasil.length} batch` : 'Tidak ada batch yang cocok'}</span>
        {disaring && <button type="button" className="inline-action" onClick={() => ubah(SARINGAN_AWAL)}>Hapus saringan</button>}
      </div>

      {hasil.length ? (
        <div className="list">{terlihat.map((b) => <ItemBatch key={b.id} b={b} k={nilaiK(b)} ke={ke(b)} dari={pathname} meta={meta(b)} />)}</div>
      ) : <Kosong ikon="search" judul="Batch tidak ditemukan">Coba kata pencarian lain, atau longgarkan saringannya.</Kosong>}
      {sisa > 0 && (
        <button type="button" className="btn secondary block" onClick={() => atur({ ...s, tampil: s.tampil + PER_HALAMAN })}>
          Tampilkan {Math.min(PER_HALAMAN, sisa)} batch lagi
        </button>
      )}
    </>
  );
}
