// Riwayat dapur: semua batch yang sudah keluar dari dapur (diambil kurir, di sekolah, disajikan, atau ditolak).
import { useMuat, useSesi } from '../../lib/sesi.jsx';
import { jam, tanggal } from '../../lib/format.js';
import { waktuAkhir } from '../../lib/riwayat.js';
import { AppBar, Halaman, Kosong, Pesan, Skeleton, TabBar } from '../../components/ui.jsx';
import DaftarRiwayat from '../../components/DaftarRiwayat.jsx';
import { TABS_DAPUR } from '../tabs.js';

const HASIL = {
  2: (b) => `${b.porsi} porsi diambil kurir`,
  3: (b) => `${b.porsiDiterima} porsi diterima`,
  4: (b) => `${b.porsiSelesai} dari ${b.porsi} porsi disajikan`,
  5: (b) => `${b.porsiSelesai} porsi ditolak: ${b.alasanTolak}`,
};

export default function RiwayatDapur() {
  const { klien, profil } = useSesi();
  const { data, loading, error, reload } = useMuat(() => klien.daftarBatch({ dapurId: profil.organisasiId }), [profil.organisasiId]);
  const terkirim = (data || []).filter((b) => b.status >= 2);
  return (
    <Halaman>
      <AppBar judul="Riwayat batch" sub={`${profil.organisasi} · batch yang sudah dikirim`} />
      <div className="content">
        {loading && !data && <Skeleton n={3} teks="Memuat riwayat dari blockchain…" />}
        {error && <Pesan judul="Riwayat belum bisa dimuat">{error.message} <button type="button" className="inline-action" onClick={() => reload()}>Coba lagi</button></Pesan>}
        {data && (terkirim.length ? (
          <DaftarRiwayat data={terkirim} mitra="sekolah" berjalan ke={(b) => `/dapur/batch/${b.kode}`}
            meta={(b) => `${b.sekolah} · ${HASIL[b.status](b)} · ${tanggal(waktuAkhir(b))} pukul ${jam(waktuAkhir(b))}`} />
        ) : <Kosong ikon="history" judul="Belum ada batch terkirim">Batch tampil di sini setelah kurir mengambilnya dari dapur.</Kosong>)}
      </div>
      <TabBar items={TABS_DAPUR} />
    </Halaman>
  );
}
