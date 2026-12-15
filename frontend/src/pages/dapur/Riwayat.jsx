// Riwayat dapur: semua batch yang sudah keluar dari dapur (diambil kurir, di sekolah, disajikan, atau ditolak).
import { useMuat, useSesi } from '../../lib/sesi.jsx';
import { AppBar, Halaman, Kosong, Pesan, Skeleton, TabBar } from '../../components/ui.jsx';
import DaftarRiwayat from '../../components/DaftarRiwayat.jsx';
import { TABS_DAPUR } from '../tabs.js';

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
          <DaftarRiwayat data={terkirim} mitra="sekolah" berjalan ke={(b) => `/dapur/batch/${b.kode}`} />
        ) : <Kosong ikon="history" judul="Belum ada batch terkirim">Batch tampil di sini setelah kurir mengambilnya dari dapur.</Kosong>)}
      </div>
      <TabBar items={TABS_DAPUR} />
    </Halaman>
  );
}
