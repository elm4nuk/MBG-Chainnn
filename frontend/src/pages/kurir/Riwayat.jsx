// Riwayat kurir: batch yang dia antar dan sudah diterima sekolah.
import { useMuat, useSesi } from '../../lib/sesi.jsx';
import { jam, tanggal } from '../../lib/format.js';
import { AppBar, Halaman, Kosong, Pesan, Skeleton, TabBar } from '../../components/ui.jsx';
import DaftarRiwayat from '../../components/DaftarRiwayat.jsx';
import { TABS_KURIR } from '../tabs.js';

export default function RiwayatKurir() {
  const { klien, profil } = useSesi();
  const { data, loading, error, reload } = useMuat(() => klien.semuaBatch(), []);
  const sudah = (data || []).filter((b) => b.status >= 3 && b.akun.kurir.toLowerCase() === profil.akun.toLowerCase());
  const diterima = (b) => b.riwayat.find((r) => r.tahap === 'Diterima sekolah')?.waktu;
  return (
    <Halaman>
      <AppBar judul="Riwayat pengantaran" sub={`${profil.organisasi} · batch yang sudah Anda serahkan`} />
      <div className="content">
        {loading && !data && <Skeleton n={3} teks="Memuat riwayat dari blockchain…" />}
        {error && <Pesan judul="Riwayat belum bisa dimuat">{error.message} <button type="button" className="inline-action" onClick={() => reload()}>Coba lagi</button></Pesan>}
        {data && (sudah.length ? (
          <DaftarRiwayat data={sudah} mitra="sekolah" berjalan ke={(b) => `/kurir/batch/${b.kode}`}
            meta={(b) => `${b.sekolah} · ${b.porsiDiterima} porsi diterima · ${tanggal(diterima(b))} pukul ${jam(diterima(b))}`} />
        ) : <Kosong ikon="history" judul="Belum ada pengantaran selesai">Batch tampil di sini setelah sekolah mencatat penerimaan.</Kosong>)}
      </div>
      <TabBar items={TABS_KURIR} />
    </Halaman>
  );
}
