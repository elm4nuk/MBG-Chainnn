// Riwayat PIC sekolah: batch yang sudah disajikan atau ditolak, urut waktu pencatatan terakhir.
import { useMuat, useSesi } from '../../lib/sesi.jsx';
import { jam, tanggal } from '../../lib/format.js';
import { waktuAkhir } from '../../lib/riwayat.js';
import { AppBar, Halaman, Kosong, Pesan, Skeleton, TabBar } from '../../components/ui.jsx';
import DaftarRiwayat from '../../components/DaftarRiwayat.jsx';
import { TABS_SEKOLAH } from '../tabs.js';

export default function RiwayatSekolah() {
  const { klien, profil } = useSesi();
  const { data, loading, error, reload } = useMuat(() => klien.daftarBatch({ sekolahId: profil.organisasiId }), [profil.organisasiId]);
  const selesai = (data || []).filter((b) => b.status >= 4);
  return (
    <Halaman>
      <AppBar judul="Riwayat batch" sub={`${profil.organisasi} · urut catatan terbaru`} />
      <div className="content">
        {loading && !data && <Skeleton n={3} teks="Memuat riwayat dari blockchain…" />}
        {error && <Pesan judul="Riwayat belum bisa dimuat">{error.message} <button type="button" className="inline-action" onClick={() => reload()}>Coba lagi</button></Pesan>}
        {data && (selesai.length ? (
          <DaftarRiwayat data={selesai} mitra="dapur" ke={(b) => `/sekolah/batch/${b.kode}`}
            meta={(b) => (b.status === 4
              ? `${b.porsiSelesai} porsi disajikan · ${tanggal(waktuAkhir(b))} pukul ${jam(waktuAkhir(b))} · ${b.riwayat.at(-1)?.oleh}`
              : `${b.porsiSelesai} porsi ditolak · ${b.alasanTolak} · ${tanggal(waktuAkhir(b))} pukul ${jam(waktuAkhir(b))}`)} />
        ) : <Kosong ikon="history" judul="Belum ada batch selesai">Batch yang sudah disajikan atau ditolak tampil di sini.</Kosong>)}
      </div>
      <TabBar items={TABS_SEKOLAH} />
    </Halaman>
  );
}
