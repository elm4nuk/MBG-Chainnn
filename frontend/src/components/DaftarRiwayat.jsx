// Tabel riwayat batch dengan saringan (cari, status, periode, sekolah/dapur) dan halaman bertahap. Beranda memakai kartu,
// riwayat memakai tabel supaya banyak batch tetap mudah dipindai. Dipakai dapur, kurir, dan PIC sekolah; logika saringannya di lib/riwayat.js.
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useSesi } from '../lib/sesi.jsx';
import { jam, tanggalRingkas } from '../lib/format.js';
import { PERIODE, SARINGAN_AWAL, STATUS_RIWAYAT, pilihanMitra, saringRiwayat, waktuAkhir } from '../lib/riwayat.js';
import { ChipKelayakan, ChipStatus, Ikon, Kosong, useKelayakan } from './ui.jsx';

const PER_HALAMAN = 10;
// Saringan terakhir per akun dan halaman: tetap ada saat pengguna membuka detail batch lalu kembali.
const ingatan = new Map();

/** Porsi pada tahap terakhir batch, mis. { n: 118, kata: 'disajikan', dari: 120 }; dari = 0 bila sama dengan porsi awal. */
function porsiAkhir(b) {
  const [n, kata] = { 2: [b.porsi, 'dikirim'], 3: [b.porsiDiterima, 'diterima'], 4: [b.porsiSelesai, 'disajikan'], 5: [b.porsiSelesai, 'ditolak'] }[b.status] || [b.porsi, 'terdaftar'];
  return { n, kata, dari: n === b.porsi ? 0 : b.porsi };
}

/** Satu baris tabel. Di HP kolom sekolah/dapur dan waktu disembunyikan; isinya pindah ke bawah kode dan status. */
function Baris({ b, k, mitra, ke, dari }) {
  const nav = useNavigate();
  const { n, kata, dari: porsiAwal } = porsiAkhir(b);
  const waktu = `${tanggalRingkas(waktuAkhir(b))}, ${jam(waktuAkhir(b))}`;
  // Seluruh baris bisa diklik; tautan di kode tetap ada untuk keyboard dan pembaca layar.
  const buka = (e) => { if (!e.target.closest('a')) nav(ke, { state: { dari } }); };
  return (
    <tr onClick={buka}>
      <td><Link to={ke} state={{ dari }} className="kode-tautan">{b.kode}</Link><span className="cell-sub">{b.menu}</span><span className="cell-sub hanya-hp">{b[mitra]}</span></td>
      <td className="hanya-lebar">{b[mitra]}</td>
      <td>
        <span className="chip-susun"><ChipStatus b={b} />{b.status < 4 && k.kode >= 2 && <ChipKelayakan kode={k.kode} />}</span>
        {b.status === 5 && <span className="cell-sub">{b.alasanTolak}</span>}
        <span className="cell-sub hanya-hp">{waktu}</span>
      </td>
      <td className="num-cell"><b>{n}</b><span className="cell-sub"><span className="hanya-lebar">{kata} </span>{porsiAwal > 0 && `dari ${porsiAwal}`}</span></td>
      <td className="num-cell hanya-lebar">{waktu}<span className="cell-sub">{b.riwayat.at(-1)?.oleh}</span></td>
    </tr>
  );
}

/**
 * @param data batch yang termasuk riwayat halaman ini  @param mitra 'sekolah' | 'dapur' (saringan pihak lain)
 * @param ke (b) => rute detail  @param berjalan tampilkan saringan "Berjalan"
 */
export default function DaftarRiwayat({ data, mitra, ke, berjalan }) {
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
        <div className="tabel-wrap tabel-riwayat">
          <table className="tabel">
            <caption className="sr-only">Riwayat batch, catatan terbaru dulu</caption>
            <thead>
              <tr>
                <th scope="col">Batch</th>
                <th scope="col" className="hanya-lebar">{mitra === 'sekolah' ? 'Sekolah' : 'Dapur'}</th>
                <th scope="col">Status</th>
                <th scope="col">Porsi</th>
                <th scope="col" className="hanya-lebar">Catatan terakhir</th>
              </tr>
            </thead>
            <tbody>{terlihat.map((b) => <Baris key={b.id} b={b} k={nilaiK(b)} mitra={mitra} ke={ke(b)} dari={pathname} />)}</tbody>
          </table>
        </div>
      ) : <Kosong ikon="search" judul="Batch tidak ditemukan">Coba kata pencarian lain, atau longgarkan saringannya.</Kosong>}
      {sisa > 0 && (
        <button type="button" className="btn secondary block" onClick={() => atur({ ...s, tampil: s.tampil + PER_HALAMAN })}>
          Tampilkan {Math.min(PER_HALAMAN, sisa)} batch lagi
        </button>
      )}
    </>
  );
}
