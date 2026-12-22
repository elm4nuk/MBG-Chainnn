// Tinjau sebelum mencatat (Figma 06, 10, 14) dan keadaan gagal jaringan + coba lagi (Figma 18).
// Selama transaksi diproses layar ini tetap tampil dengan tombol terkunci: sukses baru diumumkan setelah receipt.
import { ALASAN, diTestnet, durasi, jam, pendek } from '../../lib/format.js';
import { useSesi } from '../../lib/sesi.jsx';
import { AppBar, BilahAksi, Gambar, Halaman, Pesan } from '../../components/ui.jsx';
import { ikonKoneksiPutus, ikonPerisai, ikonTinjauSajikan, ikonTinjauSajikanToska, ikonTinjauTerima, ikonTinjauTolak } from '../../components/aset.js';

const TEKS = {
  terima: { judul: 'Tinjau penerimaan', kata: 'penerimaan', label: 'Porsi diterima', konfirmasi: 'Konfirmasi penerimaan', proses: 'Mencatat penerimaan…', ubah: 'Ubah jumlah', belum: 'Penerimaan belum tercatat.', belumPasti: 'Penerimaan belum terkonfirmasi.' },
  sajikan: { judul: 'Tinjau penyajian', kata: 'penyajian', label: 'Porsi disajikan', konfirmasi: 'Konfirmasi penyajian', proses: 'Mencatat penyajian…', ubah: 'Ubah jumlah', belum: 'Penyajian belum tercatat.', belumPasti: 'Penyajian belum terkonfirmasi.' },
  tolak: { judul: 'Tinjau penolakan', kata: 'penolakan', label: 'Porsi ditolak', konfirmasi: 'Konfirmasi penolakan', proses: 'Mencatat penolakan…', ubah: 'Ubah alasan', belum: 'Penolakan belum tercatat.', belumPasti: 'Penolakan belum terkonfirmasi.' },
};
const IKON = { terima: ikonTinjauTerima, sajikan: ikonTinjauSajikan, tolak: ikonTinjauTolak };

export default function Tinjau({ alur, b, k, n, alasan, catatan, pencatat, tx, foto, onKonfirmasi, onCoba, onUbah }) {
  const { kontrak } = useSesi();
  const t = TEKS[alur];
  const sibuk = tx?.tahap === 'memeriksa' || tx?.tahap === 'menunggu';
  const putus = tx?.tahap === 'gagal';
  const lewat = k.kode === 3;
  const kurang = alur === 'terima' ? b.porsi - n : 0;
  const waktu = lewat ? `${jam(k.batas)} · lewat ${durasi(k.lewat)}` : `${jam(k.batas)} · sisa ${durasi(k.sisa)}`;
  const status = tx?.tahap === 'memeriksa' && tx.mengunggah ? 'Mengunggah foto bukti ke database…'
    : tx?.tahap === 'memeriksa' ? 'Memeriksa aturan smart contract…'
    : tx?.tahap === 'menunggu' ? `Transaksi ${pendek(tx.txHash, 6, 4)} dikirim. Menunggu konfirmasi blok${diTestnet(kontrak) ? ' Sepolia (±15–30 detik)' : ''}…` : '';

  return (
    <Halaman>
      <AppBar judul={t.judul} sub="Langkah terakhir sebelum dicatat" kembali={onUbah} kunci={sibuk} />
      <div className="content tinjau">
        {putus && (
          <div className="banner bad statis" role="alert">
            <Gambar src={ikonKoneksiPutus} w={36} />
            <span className="grow"><b>Koneksi terputus</b><span>{tx.jejak
              ? `${t.belumPasti} Coba lagi saat sinyal pulih: aplikasi memeriksa dulu, jadi tidak tercatat dua kali.`
              : `${t.belum} Isianmu tetap tersimpan, coba lagi saat sinyal pulih.`}</span></span>
          </div>
        )}
        <section className="card ringkas" aria-label={`Ringkasan ${t.kata}`}>
          <div className="ringkas-kepala">
            <Gambar src={putus && alur === 'sajikan' ? ikonTinjauSajikanToska : IKON[alur]} w={44} />
            <div><p>Kamu akan mencatat {t.kata}</p><h2>Batch {b.kode}</h2></div>
          </div>
          <div className={`sorot ${putus ? 'netral' : alur === 'tolak' ? 'bad' : 'ok'}`}>
            <span className="sorot-label">{t.label}</span>
            <b className="sorot-nilai">{n} porsi</b>
            {alur === 'terima' && <span className={`sorot-ket${kurang > 0 ? ' warn' : ''}`}>dari {b.porsi} porsi yang dikirim{kurang > 0 ? ` · kurang ${kurang}` : ''}</span>}
            {alur === 'sajikan' && <span className="sorot-ket">dari {b.porsiDiterima} porsi yang diterima</span>}
            {alur === 'tolak' && <span className="sorot-ket bad">Alasan: {ALASAN.find((a) => a.kode === alasan)?.ringkas}</span>}
          </div>
          <dl className="rinci">
            <div><dt>Menu</dt><dd className="potong">{b.menu}</dd></div>
            {alur === 'terima' && <div><dt>Sekolah</dt><dd>{b.sekolah}</dd></div>}
            {alur !== 'terima' && <div><dt>Batas konsumsi</dt><dd className={lewat ? 't-bad' : k.kode === 2 ? 't-warn' : undefined}>{waktu}</dd></div>}
            {alur === 'tolak' && catatan && <div><dt>Catatan</dt><dd>{catatan}</dd></div>}
            {alur !== 'sajikan' && <div><dt>Foto bukti</dt><dd>{foto ? 'Dilampirkan · hash dicatat di blockchain' : 'Tanpa foto'}</dd></div>}
            <div><dt>Dicatat oleh</dt><dd>{pencatat}</dd></div>
            <div><dt>Waktu</dt><dd>Waktu blok saat konfirmasi</dd></div>
          </dl>
          {foto && <img className="tinjau-foto" src={foto.url} alt={`Foto bukti ${t.kata}`} />}
        </section>
        <Pesan jenis="info" gambar={ikonPerisai}>
          {alur === 'terima' && 'Setelah dikonfirmasi, catatan masuk ke blockchain dan tidak bisa diubah. Pastikan jumlahnya sudah benar.'}
          {alur === 'sajikan' && `Kontrak hanya menerima penyajian sebelum ${jam(k.batas)}. Kalau batas terlewat saat konfirmasi, transaksi dibatalkan dan kamu bisa mencatat penolakan.`}
          {alur === 'tolak' && 'Status batch menjadi Ditolak. Pengawas BGN dan dinas kesehatan bisa melihat alasan ini di halaman Pantau.'}
        </Pesan>
      </div>
      <BilahAksi susun kelas="aksi-tinjau">
        <p className="tinjau-status" role="status" aria-live="polite">{status}</p>
        {putus
          ? <button type="button" className="btn primary block" onClick={onCoba}>Coba lagi</button>
          : (
            <button type="button" className={`btn ${alur === 'tolak' ? 'danger-solid' : 'success'} block`} onClick={onKonfirmasi} disabled={sibuk} aria-busy={sibuk || undefined}>
              {sibuk && <span className="putar" aria-hidden="true" />}{sibuk ? t.proses : t.konfirmasi}
            </button>
          )}
        <button type="button" className="btn secondary block" onClick={onUbah} disabled={sibuk}>{t.ubah}</button>
      </BilahAksi>
    </Halaman>
  );
}
