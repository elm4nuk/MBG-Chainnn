// Beranda petugas dapur SPPG: batch per tahap, dari belum dimasak sampai selesai di sekolah.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMuat, useSesi } from '../../lib/sesi.jsx';
import { jam, teksBatas } from '../../lib/format.js';
import { Halaman, Ikon, ItemBatch, KepalaBeranda, Kosong, Pesan, Skeleton, Statistik, TabBar, useKelayakan } from '../../components/ui.jsx';
import { kelompokRencana, tanggalIso } from '../../lib/rencana.js';
import { TABS_DAPUR } from '../tabs.js';
import { useRencana } from './useRencana.js';

const MAKS_KARTU = 3; // per bagian; sisanya dibuka lewat tombol supaya beranda tetap pendek

/** Satu tahap batch. `riwayat`: sisa kartunya ada di halaman Riwayat, bukan dibuka di sini. */
function Bagian({ judul, isi, meta, riwayat }) {
  const [semua, setSemua] = useState(false);
  if (!isi.length) return null;
  const tampil = semua ? isi : isi.slice(0, MAKS_KARTU);
  return (
    <>
      <div className="sec-h"><h2>{judul}</h2><span className="sec-sub">{isi.length} batch</span></div>
      <div className="list">{tampil.map(({ b, k }) => <ItemBatch key={b.id} b={b} k={k} ke={`/dapur/batch/${b.kode}`} meta={meta(b)} />)}</div>
      {isi.length > MAKS_KARTU && (riwayat
        ? <Link to="/dapur/riwayat" className="btn secondary block">Lihat semua di Riwayat</Link>
        : <button type="button" className="btn secondary block" aria-expanded={semua} onClick={() => setSemua(!semua)}>{semua ? 'Ringkas lagi' : `Tampilkan ${isi.length - MAKS_KARTU} lagi`}</button>)}
    </>
  );
}

export default function BerandaDapur() {
  const { klien, profil, detak, sekarang } = useSesi();
  const { daftar } = useRencana();
  const nilaiK = useKelayakan();
  const { data, loading, error, reload } = useMuat(() => klien.daftarBatch({ dapurId: profil.organisasiId }), [profil.organisasiId]);
  useEffect(() => { if (detak && detak % 2 === 0) reload(true); }, [detak]);
  const semua = (data || []).map((b) => ({ b, k: nilaiK(b) })).sort((p, q) => q.b.id - p.b.id);
  const per = (s) => semua.filter((x) => s.includes(x.b.status));
  const waktu = (b, t) => jam(b.riwayat.find((r) => r.tahap === t)?.waktu);

  const hariIni = tanggalIso(sekarang());
  const rencanaHariIni = kelompokRencana(daftar, data, hariIni).find((h) => h.tanggal === hariIni)?.belum || 0;

  return (
    <Halaman>
      <KepalaBeranda />
      <div className="content beranda">
        {data && (
          <Statistik label="Ringkasan batch dapur" items={[
            { label: 'Belum dimasak', nilai: per([0]).length, nada: 'netral', ket: 'Catat selesai masak' },
            { label: 'Menunggu kurir', nilai: per([1]).length, nada: 'pend', ket: `Hitungan ${teksBatas()} berjalan` },
            { label: 'Dalam perjalanan', nilai: per([2, 3]).length, nada: 'pend', ket: 'Diantar atau di sekolah' },
            { label: 'Selesai', nilai: per([4, 5]).length, nada: 'ok', ket: `${per([4]).length} disajikan · ${per([5]).length} ditolak` },
          ]} />
        )}
        <div className="aksi-utama">
          <Link to="/dapur/baru" className="btn primary block"><Ikon n="plus" />Daftarkan batch baru</Link>
          <p className="help"><Ikon n="clock" />Hitungan batas {teksBatas()} dimulai saat Anda mencatat selesai masak, bukan saat batch didaftarkan.</p>
        </div>
        {data && rencanaHariIni > 0 && <Pesan jenis="info" ikon="kalender">{rencanaHariIni} rencana untuk hari ini belum jadi batch. <Link to="/dapur/rencana">Buka rencana</Link></Pesan>}
        {loading && !data && <Skeleton n={3} teks="Memuat batch dapur dari blockchain…" />}
        {error && <Pesan>{error.message}</Pesan>}
        {data && !semua.length && <Kosong ikon="bowl" judul="Belum ada batch">Daftarkan batch untuk setiap sekolah tujuan, lalu tempel label QR pada wadahnya.</Kosong>}
        <Bagian judul="Perlu dicatat selesai masak" isi={per([0])} meta={(b) => `${b.porsi} porsi untuk ${b.sekolah} · didaftarkan ${waktu(b, 'Didaftarkan')}`} />
        <Bagian judul="Menunggu kurir" isi={per([1])} meta={(b) => `${b.porsi} porsi untuk ${b.sekolah} · selesai masak ${jam(b.waktuMasak)}`} />
        <Bagian judul="Dalam perjalanan" isi={per([2])} meta={(b) => `${b.sekolah} · diambil ${b.riwayat.find((r) => r.tahap === 'Diambil kurir')?.oleh} ${waktu(b, 'Diambil kurir')}`} />
        <Bagian judul="Di sekolah" isi={per([3])} meta={(b) => `${b.sekolah} · diterima ${b.porsiDiterima} porsi ${waktu(b, 'Diterima sekolah')}`} />
        <Bagian judul="Selesai" riwayat isi={per([4, 5])} meta={(b) => `${b.sekolah} · ${b.status === 4 ? `${b.porsiSelesai} porsi disajikan` : `ditolak: ${b.alasanTolak}`}`} />
      </div>
      <TabBar items={TABS_DAPUR} />
    </Halaman>
  );
}
