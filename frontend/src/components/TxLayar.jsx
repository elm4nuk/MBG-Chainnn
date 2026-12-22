// Layar hasil pencatatan untuk dapur, kurir, Puskesmas, dan laporan insiden:
// memeriksa → menunggu konfirmasi → tercatat (bukti dari receipt) | koneksi terputus | dibatalkan kontrak.
// Sukses hanya ditampilkan setelah receipt diterima. Alur PIC sekolah memakai layar sendiri (pages/sekolah).
import { AppBar, Gambar, Ikon, TautanEtherscan } from './ui.jsx';
import { KartuBukti, KartuRespons, LayarHasil } from './Alur.jsx';
import { ikonKoneksiPutus } from './aset.js';
import { useSesi } from '../lib/sesi.jsx';
import { diTestnet, jam } from '../lib/format.js';

export default function TxLayar({ tx, teks, onSelesai, labelSelesai = 'Kembali ke Beranda', onKembali, onUlang, aksiDitolak }) {
  const { profil, kontrak } = useSesi();

  if (tx.tahap === 'memeriksa' || tx.tahap === 'menunggu') {
    const kirim = tx.tahap === 'menunggu';
    return (
      <>
        <AppBar judul="Mencatat ke blockchain" sub="Jangan tutup aplikasi" />
        <div className="status-wrap" role="status" aria-live="polite">
          <div className="spinner" aria-hidden="true" />
          <h2>{teks.menunggu}</h2>
          <p>{diTestnet(kontrak)
            ? 'Dikirim ke jaringan Sepolia… biasanya 15–30 detik. Hasil baru ditampilkan setelah blok mengonfirmasi.'
            : 'Biasanya hanya beberapa detik. Hasil baru ditampilkan setelah blok mengonfirmasi.'}</p>
          <ol className="steps">
            <li className={kirim ? 'done' : 'now'}><span className="ic">{kirim && <Ikon n="check" />}</span><span>{kirim ? `Dikirim · ${jam(tx.dikirim)}` : tx.mengunggah ? 'Mengunggah foto bukti ke database' : 'Memeriksa aturan smart contract'}</span></li>
            <li className={kirim ? 'now' : 'todo'}><span className="ic" /><span>Menunggu konfirmasi jaringan</span></li>
            <li className="todo"><span className="ic" /><span>Tercatat permanen</span></li>
          </ol>
          {kirim && tx.txHash && diTestnet(kontrak) && <p><TautanEtherscan nilai={tx.txHash} /></p>}
        </div>
      </>
    );
  }

  if (tx.tahap === 'tercatat') {
    const b = tx.bukti;
    return (
      <LayarHasil nada="ok" judul={teks.tercatat} pesan={typeof teks.pesan === 'function' ? teks.pesan(b) : teks.pesan}
        aksi={<button type="button" className="btn primary block" onClick={onSelesai}>{labelSelesai}</button>}>
        <KartuBukti bukti={b} pencatat={profil?.nama} />
        {tx.dipulihkan && <p className="hasil-catatan" role="status">Pencatatan pertama ternyata sudah masuk, jadi tidak dikirim ulang.</p>}
      </LayarHasil>
    );
  }

  const e = tx.error || {};
  if (e.jenis === 'jaringan') {
    // tx.jejak ada = koneksi putus SETELAH pengiriman dimulai: bisa jadi pencatatan sudah masuk blok. Layar tidak
    // mengklaim "belum tersimpan" dan tidak menawarkan Kembali (mengisi ulang bisa mencatat dua kali); Coba lagi
    // memeriksa dulu nasib kiriman tadi.
    const belumPasti = !!tx.jejak;
    return (
      <>
        <AppBar judul={belumPasti ? 'Belum terkonfirmasi' : 'Belum tercatat'} sub="Koneksi ke jaringan MBG-Chain" />
        <div className="status-wrap" role="alert">
          <Gambar src={ikonKoneksiPutus} w={72} />
          <h2>Koneksi terputus</h2>
          <p>{belumPasti
            ? 'Koneksi putus saat pencatatan dikirim, jadi belum pasti sudah masuk atau belum. Tekan Coba lagi saat sinyal pulih: aplikasi memeriksa dulu, sehingga tidak tercatat dua kali.'
            : 'Pencatatan belum tersimpan di blockchain. Isianmu tetap ada; coba lagi saat sinyal pulih.'}</p>
        </div>
        <div className="actions aksi-tx">
          <div className="aksi-tombol">
            {!belumPasti && <button type="button" className="btn secondary" onClick={onKembali}>Kembali</button>}
            <button type="button" className="btn primary" onClick={onUlang}>Coba lagi</button>
          </div>
        </div>
      </>
    );
  }
  const batas = e.kode === 'BatasWaktuTerlewati' && e.detail ? Number(e.detail.batasKonsumsi ?? e.detail[0]) : 0;
  return (
    <LayarHasil nada="bad" gagal judul={teks.ditolak || 'Pencatatan tidak tercatat'}
      pesan={batas ? `Batas konsumsi (${jam(batas)}) sudah terlewati. Batch ini tidak boleh disajikan.` : e.message}
      aksi={aksiDitolak && e.kode === aksiDitolak.kode
        ? <button type="button" className="btn primary block" onClick={aksiDitolak.onClick}>{aksiDitolak.label}</button>
        : <button type="button" className="btn primary block" onClick={onKembali}>Kembali</button>}>
      {e.jenis === 'ditolak' && <KartuRespons kode={e.kode} waktu={tx.waktuGagal} />}
    </LayarHasil>
  );
}
