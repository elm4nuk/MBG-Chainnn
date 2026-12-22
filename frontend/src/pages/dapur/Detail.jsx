// Detail batch untuk dapur: label QR (cetak) dan catat selesai masak (UC-02).
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMuat, useSesi, useTx } from '../../lib/sesi.jsx';
import { jam, lamaBatas, teksBatas } from '../../lib/format.js';
import { AppBar, BilahAksi, Halaman, Hero, Ikon, InfoBatch, Kosong, Overlay, Pesan, Riwayat, Skeleton, TataDetail, useAsal, useKelayakan } from '../../components/ui.jsx';
import { BuktiBatch } from '../../components/Bukti.jsx';
import { FotoLapangan, PilihFoto } from '../../components/FotoBukti.jsx';
import { aksiBerfoto } from '../../lib/fotoBukti.js';
import { LabelQR } from '../../components/Qr.jsx';
import TxLayar from '../../components/TxLayar.jsx';

export default function DetailDapur() {
  const { kode } = useParams();
  const { klien, profil, sekarang, bukti } = useSesi();
  const nilaiK = useKelayakan();
  const kembali = useAsal('/dapur');
  const { data: b, loading, error, reload } = useMuat(() => klien.batch(kode), [kode]);
  const { tx, jalankan, ulangi, tutup } = useTx();
  const [tanya, setTanya] = useState(false);
  const [foto, setFoto] = useState(null);
  const [galatFoto, setGalatFoto] = useState('');

  if (loading && !b) return <Halaman><AppBar judul={`Batch ${kode}`} kembali={kembali} /><div className="content"><Skeleton n={3} teks="Memuat data batch…" /></div></Halaman>;
  if (error || !b) return <Halaman><AppBar judul={`Batch ${kode}`} kembali={kembali} /><div className="content"><Kosong ikon="search" judul="Batch tidak ditemukan">{error?.message}</Kosong></div></Halaman>;

  if (tx) {
    return (
      <Halaman>
        <TxLayar tx={tx}
          teks={{ menunggu: 'Mencatat selesai masak…', tercatat: 'Selesai masak tercatat', ditolak: 'Pencatatan ditolak sistem',
            pesan: (x) => `Batch ${b.kode} selesai dimasak pukul ${jam(x.waktu)}. Batas konsumsi ${jam(x.waktu + lamaBatas())}.` }}
          labelSelesai="Kembali ke batch" onSelesai={() => { tutup(); setFoto(null); reload(); }}
          onKembali={() => { tutup(); reload(); }}
          onUlang={ulangi} />
      </Halaman>
    );
  }

  const k = nilaiK(b);
  const milikSendiri = b.dapurId === profil.organisasiId;
  return (
    <Halaman>
      <AppBar judul={`Batch ${b.kode}`} sub={`${b.dapur} → ${b.sekolah}`} kembali={kembali} />
      <div className={`content${b.status === 0 && milikSendiri ? ' ber-bilah' : ''}`}>
        <TataDetail
          utama={<>
            {!milikSendiri && <Pesan>Batch ini milik {b.dapur}. Anda hanya dapat melihat datanya.</Pesan>}
            <Hero b={b} k={k} />
            {b.status === 0 && <Pesan jenis="info" ikon="clock">Hitungan batas {teksBatas()} dimulai saat Anda mencatat selesai masak, bukan saat batch didaftarkan.</Pesan>}
            {b.status === 1 && <Pesan jenis="info" ikon="truck">Batch siap diambil. Kurir memindai QR ini saat mengambil, dan pengambilan tercatat atas nama kurir.</Pesan>}
            <LabelQR b={b} />
            <button type="button" className="btn secondary block" onClick={() => window.print()}><Ikon n="printer" />Cetak label QR</button>
            <InfoBatch b={b} />
          </>}
          samping={<>
            <Riwayat b={b} k={k} />
            <FotoLapangan b={b} />
            <BuktiBatch kode={b.kode} />
          </>} />
      </div>
      {b.status === 0 && milikSendiri && (
        <BilahAksi petunjuk={`Hitungan ${teksBatas()} dimulai dari waktu blok saat dicatat.`}>
          <button type="button" className="btn primary" onClick={() => setTanya(true)}><Ikon n="check" />Catat selesai masak</button>
        </BilahAksi>
      )}

      {tanya && (
        <Overlay jenis="dialog" label="Catat selesai masak">
          <h2>Catat selesai masak?</h2>
          <dl className="kv">
            <dt>Batch</dt><dd>{b.kode} · {b.porsi} porsi</dd>
            <dt>Sekolah tujuan</dt><dd>{b.sekolah}</dd>
            <dt>Waktu</dt><dd>{jam(sekarang())}</dd>
            <dt>Batas konsumsi</dt><dd>{jam(sekarang() + lamaBatas())}</dd>
          </dl>
          <PilihFoto label="Foto ompreng berlabel" wajib nilai={foto} onChange={(f) => { setFoto(f); setGalatFoto(''); }} galat={galatFoto}
            petunjuk="Foto ompreng yang sudah tertutup dan berlabel jam batas konsumsi. Sidik jari foto ini dicatat di blockchain." />
          <p className="warn-line">Hitungan {teksBatas()} dimulai dari waktu blok saat dicatat. Catat hanya jika makanan benar-benar sudah matang.</p>
          <div className="row">
            <button type="button" className="btn secondary" onClick={() => setTanya(false)}>Batal</button>
            <button type="button" className="btn primary" onClick={() => {
              if (!foto) { setGalatFoto('Foto ompreng wajib dilampirkan sebelum mencatat selesai masak.'); return; }
              setTanya(false);
              jalankan(aksiBerfoto(bukti, foto, { batch: b.id, tahap: 'masak', akun: profil.akun }, (hash, opsi) => klien.catatSelesaiMasak(b.id, hash, opsi)));
            }}>Catat sekarang</button>
          </div>
        </Overlay>
      )}
    </Halaman>
  );
}
