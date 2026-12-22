// Verifikasi publik tanpa login (UC-12): orang tua atau siapa pun memindai QR batch dan melihat riwayatnya
// langsung dari smart contract, lengkap dengan bukti transaksi di blockchain (UC-10).
import { useNavigate, useParams } from 'react-router-dom';
import { useMuat, useSesi } from '../../lib/sesi.jsx';
import { berandaUntuk, jam } from '../../lib/format.js';
import { AppBar, Halaman, Hero, Ikon, InfoBatch, Kosong, Pesan, Riwayat, Skeleton, TataDetail, useKelayakan } from '../../components/ui.jsx';
import { BuktiBlockchain, useJejak } from '../../components/Bukti.jsx';
import { FotoLapangan } from '../../components/FotoBukti.jsx';
import { PemindaiQR, periksaKodeBatch } from '../../components/Qr.jsx';

function DetailPublik({ kode, kembali }) {
  const { klien } = useSesi();
  const nilaiK = useKelayakan();
  const { data, loading, error, reload } = useMuat(() => klien.batch(kode).then((b) => ({ b })), [kode]);
  const { data: jejak, error: galatJejak } = useJejak(kode);

  if (loading && !data) return <div className="content"><Skeleton n={3} teks={`Membaca batch ${kode} dari blockchain…`} /></div>;
  if (error || !data) {
    const jaringan = error?.jenis === 'jaringan';
    return (
      <div className="content">
        <Kosong ikon={jaringan ? 'refresh' : 'search'} judul={jaringan ? 'Batch belum bisa dimuat' : 'Batch tidak ditemukan'}>
          {jaringan ? error.message : `Tidak ada batch ${kode} di MBG-Chain. Periksa kembali kode QR.`}
        </Kosong>
        {jaringan && <button type="button" className="btn primary block" onClick={() => reload()}>Coba lagi</button>}
        <button type="button" className="btn secondary block" onClick={kembali}><Ikon n="qr" />Pindai batch lain</button>
      </div>
    );
  }
  const { b } = data;
  const k = nilaiK(b);
  const aman = b.status === 4;
  return (
    <div className="content">
      <TataDetail
        utama={<>
          <Pesan jenis={aman ? 'info' : b.status === 5 ? 'bad' : 'info'} ikon="shield">
            {aman && `Batch ini disajikan pukul ${jam(b.riwayat.at(-1)?.waktu)}, sebelum batas konsumsi ${jam(k.batas)}.`}
            {b.status === 5 && `Batch ini ditolak sekolah (${b.alasanTolak}) dan tidak dibagikan kepada siswa.`}
            {b.status < 4 && 'Batch ini masih dalam proses. Data di bawah dibaca langsung dari smart contract.'}
          </Pesan>
          <Hero b={b} k={k} />
          {b.jumlahInsiden > 0 && <Pesan jenis="warn" ikon="flag">{b.jumlahInsiden} laporan insiden tercatat untuk batch ini.</Pesan>}
          <InfoBatch b={b} />
        </>}
        samping={<>
          <Riwayat b={b} k={k} />
          <FotoLapangan b={b} />
          {jejak ? <BuktiBlockchain jejak={jejak} />
            : galatJejak ? <Pesan>Bukti transaksi gagal dimuat: {galatJejak.message}</Pesan>
              : <Skeleton n={1} teks="Membaca bukti transaksi dari blockchain…" />}
        </>} />
    </div>
  );
}

export default function Verifikasi() {
  const { kode } = useParams();
  const { profil, klien } = useSesi();
  const nav = useNavigate();
  const keluar = profil ? berandaUntuk(profil) : '/masuk';

  if (!kode) {
    return (
      <Halaman gelap>
        <PemindaiQR judul="Verifikasi batch" kembali={keluar} petunjuk="Arahkan kamera ke QR pada wadah makanan"
          onKode={async (k) => {
            const { batch, galat } = await periksaKodeBatch(klien, k);
            if (galat) return galat;
            nav(`/verifikasi/${batch.kode}`);
            return null;
          }} />
      </Halaman>
    );
  }
  return (
    <Halaman>
      <AppBar judul={`Batch ${kode}`} sub="Verifikasi publik · dibaca langsung dari blockchain" kembali="/verifikasi" />
      <DetailPublik kode={kode} kembali={() => nav('/verifikasi')} />
    </Halaman>
  );
}
