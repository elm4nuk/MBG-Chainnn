// Layar hasil alur PIC sekolah (Figma 07, 11, 15, 17). Sukses dirender dari bukti receipt; kegagalan dari
// respons kontrak. Angka porsi, waktu, dan alasan diambil dari event transaksi, bukan dari isian form.
import { durasi, durasiKata, jam, ALASAN, teksBatas } from '../../lib/format.js';
import { Halaman } from '../../components/ui.jsx';
import { KartuBerikutnya, KartuBukti, KartuRespons, LayarHasil } from '../../components/Alur.jsx';
import { ikonBerikutnyaBahaya, ikonBerikutnyaInfo, ikonBerikutnyaJam, ikonBerikutnyaLapor } from '../../components/aset.js';

const FUNGSI = { terima: 'terimaBatch', sajikan: 'catatPenyajian', tolak: 'tolakBatch' };
const KATA = { terima: 'Penerimaan', sajikan: 'Penyajian', tolak: 'Penolakan' };

export function HasilTercatat({ alur, b, tx, n, alasan, pencatat, sekarang, onBeranda, onBatch, onRiwayat }) {
  const bukti = tx.bukti;
  const batas = b.batasKonsumsi;
  const ev = bukti.event || {};
  let isi;
  if (alur === 'terima') {
    const porsi = ev.BatchDiterima?.porsiDiterima ?? n;
    const sisa = batas - sekarang;
    isi = {
      nada: 'ok', judul: 'Penerimaan tercatat', pesan: `${porsi} porsi batch ${b.kode} diterima pukul ${jam(bukti.waktu)}.`,
      kartu: sisa > 0
        ? <KartuBerikutnya ikon={ikonBerikutnyaJam} judul="Langkah berikutnya">Periksa kondisi makanan, lalu Sajikan atau Tolak sebelum {jam(batas)}. Sisa {durasi(sisa)}.</KartuBerikutnya>
        : <KartuBerikutnya ikon={ikonBerikutnyaBahaya} judul={`Batas ${teksBatas()} sudah lewat`}>Batch tiba setelah batas {jam(batas)}. Jangan disajikan. Catat penolakan supaya keterlambatan ini bisa ditelusuri pengawas.</KartuBerikutnya>,
      aksi: (
        <>
          <button type="button" className="btn primary block" onClick={onBeranda}>Kembali ke Beranda</button>
          <button type="button" className="btn secondary block" onClick={onBatch}>{sisa > 0 ? 'Lanjut ke batch ini' : 'Catat penolakan'}</button>
        </>
      ),
    };
  } else if (alur === 'sajikan') {
    const porsi = ev.BatchDisajikan?.porsiDisajikan ?? n;
    isi = {
      nada: 'ok', judul: 'Batch disajikan',
      pesan: `${porsi} porsi batch ${b.kode} disajikan pukul ${jam(bukti.waktu)}, ${durasiKata(Math.max(0, batas - bukti.waktu))} sebelum batas.`,
      kartu: <KartuBerikutnya ikon={ikonBerikutnyaLapor} judul="Ada keluhan setelah makan?">Laporkan lewat tab Lapor dan pilih batch {b.kode}. Laporan tertaut ke riwayat batch ini.</KartuBerikutnya>,
      aksi: (
        <>
          <button type="button" className="btn primary block" onClick={onBeranda}>Kembali ke Beranda</button>
          <button type="button" className="btn secondary block" onClick={onRiwayat}>Lihat di Riwayat</button>
        </>
      ),
    };
  } else {
    const porsi = ev.BatchDitolak?.porsiDitolak ?? n;
    const kode = Number(ev.BatchDitolak?.alasan ?? alasan);
    isi = {
      nada: 'bad', judul: 'Penolakan tercatat',
      pesan: `${porsi} porsi batch ${b.kode} ditahan dan tidak disajikan. Alasan: ${ALASAN.find((a) => a.kode === kode)?.ringkas}.`,
      kartu: <KartuBerikutnya ikon={ikonBerikutnyaInfo} judul="Setelah ini">Pisahkan makanan dan ikuti arahan dapur SPPG. Kalau ada siswa sakit, laporkan lewat tab Lapor.</KartuBerikutnya>,
      aksi: (
        <>
          <button type="button" className="btn primary block" onClick={onBeranda}>Kembali ke Beranda</button>
          <button type="button" className="btn secondary block" onClick={onRiwayat}>Lihat di Riwayat</button>
        </>
      ),
    };
  }
  return (
    <Halaman>
      <LayarHasil nada={isi.nada} judul={isi.judul} pesan={isi.pesan} aksi={isi.aksi}>
        {isi.kartu}
        <KartuBukti bukti={bukti} pencatat={pencatat} />
        {tx.dipulihkan && <p className="hasil-catatan" role="status">Pencatatan pertama ternyata sudah masuk, jadi tidak dikirim ulang.</p>}
      </LayarHasil>
    </Halaman>
  );
}

/** Transaksi dibatalkan kontrak. jenis: 'batas' (lewat batas saat konfirmasi) | 'basi' (status sudah berubah) | 'ditolak'. */
export function HasilDitolak({ alur, jenis, b, tx, onTolak, onBeranda, onBatch }) {
  const e = tx.error || {};
  const batas = Number(e.detail?.batasKonsumsi) || b.batasKonsumsi;
  let isi;
  if (jenis === 'batas') {
    isi = {
      judul: 'Penyajian tidak tercatat',
      pesan: `Batas ${b.kode} (${jam(batas)}) terlewat saat transaksi diproses. Status batch tetap Diterima.`,
      kartu: <KartuBerikutnya ikon={ikonBerikutnyaBahaya} judul="Jangan sajikan makanan ini">Catat penolakan supaya keputusanmu tercatat dan bisa ditelusuri pengawas.</KartuBerikutnya>,
      aksi: (
        <>
          <button type="button" className="btn danger-solid block" onClick={onTolak}>Catat penolakan</button>
          <button type="button" className="btn secondary block" onClick={onBeranda}>Kembali ke Beranda</button>
        </>
      ),
    };
  } else if (jenis === 'basi') {
    isi = {
      judul: `${KATA[alur]} tidak tercatat`,
      pesan: `Status batch ${b.kode} sudah berubah sejak layar ini dibuka, misalnya dicatat dari perangkat lain. Tidak ada catatan ganda yang dibuat.`,
      kartu: <KartuBerikutnya ikon={ikonBerikutnyaInfo} judul="Lihat status terbaru">Buka lagi batch ini untuk melihat catatan yang sudah ada di blockchain.</KartuBerikutnya>,
      aksi: (
        <>
          <button type="button" className="btn primary block" onClick={onBatch}>Lihat batch ini</button>
          <button type="button" className="btn secondary block" onClick={onBeranda}>Kembali ke Beranda</button>
        </>
      ),
    };
  } else {
    isi = {
      judul: `${KATA[alur]} tidak tercatat`,
      // KirimanTidakPasti: nasib kiriman sebelumnya tidak bisa dipastikan, jadi jangan klaim status tidak berubah
      pesan: e.kode === 'KirimanTidakPasti' ? e.message : `${e.message || 'Kontrak membatalkan transaksi ini.'} Status batch ${b.kode} tidak berubah.`,
      kartu: null,
      aksi: (
        <>
          <button type="button" className="btn primary block" onClick={onBatch}>Kembali ke batch</button>
          <button type="button" className="btn secondary block" onClick={onBeranda}>Kembali ke Beranda</button>
        </>
      ),
    };
  }
  return (
    <Halaman>
      <LayarHasil nada="bad" gagal judul={isi.judul} pesan={isi.pesan} aksi={isi.aksi}>
        {isi.kartu}
        {e.jenis === 'ditolak' && <KartuRespons fungsi={FUNGSI[alur]} kode={e.kode} waktu={tx.waktuGagal} />}
      </LayarHasil>
    </Halaman>
  );
}
