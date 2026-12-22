// Detail batch untuk PIC sekolah (Figma 04, 08, 12) dan pengatur alurnya: terima, sajikan, atau tolak
// (UC-04, UC-06, UC-07). Urutan layar: detail → sheet isian → Tinjau → (menunggu receipt) → hasil.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMuat, useSesi, useTx } from '../../lib/sesi.jsx';
import { pendek, teksBatas } from '../../lib/format.js';
import { alasanAwal, jenisGagal, periksaPorsi, periksaSajikan, periksaTolak, tindakanPic } from '../../lib/aturan.js';
import { AppBar, BilahAksi, Halaman, Hero, Ikon, InfoBatch, Kosong, Pesan, Riwayat, Skeleton, TataDetail, useAsal, useKelayakan } from '../../components/ui.jsx';
import { BuktiBatch } from '../../components/Bukti.jsx';
import { FotoLapangan } from '../../components/FotoBukti.jsx';
import { aksiBerfoto } from '../../lib/fotoBukti.js';
import { SheetSajikan, SheetTerima, SheetTolak } from './FormAlur.jsx';
import Tinjau from './Tinjau.jsx';
import { HasilDitolak, HasilTercatat } from './Hasil.jsx';

const angka = (v) => parseInt(String(v), 10) || 0;

export default function DetailSekolah() {
  const { kode } = useParams();
  const { klien, profil, akunDemo, sekarang, detak, bukti } = useSesi();
  const nav = useNavigate();
  const nilaiK = useKelayakan();
  const kembali = useAsal('/sekolah');
  const { data: b, loading, error, reload } = useMuat(() => klien.batch(kode), [kode]);
  const { tx, jalankan, ulangi, tutup } = useTx();
  const [lapisan, setLapisan] = useState(null); // sheet yang terbuka: terima | sajikan | tolak
  const [alur, setAlur] = useState(null);       // alur yang sedang dikerjakan
  const [tinjau, setTinjau] = useState(false);
  const [porsi, setPorsi] = useState('');
  const [cek, setCek] = useState([false, false, false]);
  const [alasan, setAlasan] = useState(2);
  const [catatan, setCatatan] = useState('');
  const [foto, setFoto] = useState(null); // foto bukti: opsional saat terima, wajib saat tolak
  const [galat, setGalat] = useState({});
  const [menyegarkan, setMenyegarkan] = useState(false); // setelah hasil: tunggu status terbaru sebelum tombol aksi tampil lagi

  useEffect(() => {
    if (tinjau || tx?.tahap === 'tercatat' || tx?.tahap === 'gagal') window.scrollTo(0, 0);
  }, [tinjau, tx?.tahap]);

  // Selama tidak ada isian yang sedang dikerjakan, status batch disegarkan diam-diam tiap 30 detik.
  const diam = !lapisan && !tinjau && !tx;
  useEffect(() => { if (diam && detak && detak % 2 === 0) reload(true); }, [detak]);

  const judul = `Batch ${b?.kode || kode}`;
  if ((loading && !b) || menyegarkan) return <Halaman><AppBar judul={judul} kembali={kembali} /><div className="content"><Skeleton n={3} teks="Memuat data batch dari blockchain…" /></div></Halaman>;
  if (error && !b) {
    const jaringan = error.jenis === 'jaringan';
    return (
      <Halaman><AppBar judul={judul} kembali={kembali} />
        <div className="content">
          <Kosong ikon={jaringan ? 'refresh' : 'search'} judul={jaringan ? 'Batch belum bisa dimuat' : 'Batch tidak ditemukan'}>
            {jaringan ? error.message : `${kode} belum terdaftar di blockchain. Cek label wadah, lalu pindai ulang.`}
          </Kosong>
          {jaringan
            ? <button type="button" className="btn primary block" onClick={() => reload()}>Coba lagi</button>
            : <Link to="/sekolah/pindai" className="btn primary block">Pindai ulang</Link>}
        </div>
      </Halaman>
    );
  }

  const k = nilaiK(b);
  const lewat = k.kode === 3;
  const boleh = tindakanPic(b, k, profil.organisasiId);
  if (!boleh.milik) {
    return (
      <Halaman><AppBar judul={judul} kembali={kembali} />
        <div className="content">
          <Pesan judul="Batch ini bukan untuk sekolahmu">{b.kode} ditujukan ke {b.sekolah}. Cek label wadah, lalu pindai ulang.</Pesan>
          <Link to="/sekolah/pindai" className="btn primary block">Pindai ulang</Link>
          <Link to="/sekolah" className="btn secondary block">Kembali ke Beranda</Link>
        </div>
      </Halaman>
    );
  }

  const idPetugas = akunDemo?.petugas?.find((a) => a.akun.toLowerCase() === profil.akun.toLowerCase())?.id || pendek(profil.akun, 6, 4);
  const pencatat = `${profil.nama} · ${idPetugas}`;
  const n = angka(porsi);

  // ---------------------------------------------------------------- isian
  function bukaTerima() { setAlur('terima'); setPorsi(String(b.porsi)); setFoto(null); setGalat({}); setLapisan('terima'); }
  function bukaSajikan() { setAlur('sajikan'); setPorsi(String(b.porsiDiterima)); setCek([false, false, false]); setGalat({}); setLapisan('sajikan'); }
  function bukaTolak(a) { setAlur('tolak'); setAlasan(a ?? alasanAwal(lewat)); setPorsi(String(b.porsiDiterima)); setCatatan(''); setFoto(null); setGalat({}); setLapisan('tolak'); }
  const ubah = (setter) => (v) => { setter(v); setGalat({}); };

  function keTinjau() {
    let g = {};
    if (alur === 'terima') { const p = periksaPorsi('terima', porsi, b); if (p) g.porsi = p; }
    if (alur === 'sajikan') g = periksaSajikan({ cek, porsi }, b, lewat);
    if (alur === 'tolak') {
      g = periksaTolak({ alasan, porsi }, b, lewat);
      if (!foto) g.foto = 'Foto kondisi makanan wajib dilampirkan untuk penolakan.';
    }
    setGalat(g);
    if (Object.keys(g).length) return;
    setLapisan(null);
    setTinjau(true);
  }

  // ---------------------------------------------------------------- transaksi
  function konfirmasi() {
    const meta = { batch: b.id, tahap: alur, akun: profil.akun };
    if (alur === 'terima') jalankan(aksiBerfoto(bukti, foto, meta, (hash, opsi) => klien.terimaBatch(b.id, n, hash, opsi)));
    if (alur === 'sajikan') jalankan((opsi) => klien.catatPenyajian(b.id, n, opsi));
    if (alur === 'tolak') jalankan(aksiBerfoto(bukti, foto, meta, (hash, opsi) => klien.tolakBatch(b.id, alasan, n, catatan.trim(), hash, opsi)));
  }

  async function keBatch() {
    setMenyegarkan(true);
    tutup(); setTinjau(false); setLapisan(null); setAlur(null);
    await reload(true);
    setMenyegarkan(false);
  }
  function ubahIsian() { tutup(); setTinjau(false); setLapisan(alur); }

  if (tx?.tahap === 'tercatat') {
    return (
      <HasilTercatat alur={alur} b={b} tx={tx} n={n} alasan={alasan} pencatat={pencatat} sekarang={sekarang()}
        onBeranda={() => nav('/sekolah')} onBatch={keBatch} onRiwayat={() => nav('/sekolah/riwayat')} />
    );
  }
  if (tx?.tahap === 'gagal' && jenisGagal(tx.error) !== 'jaringan') {
    return (
      <HasilDitolak alur={alur} jenis={jenisGagal(tx.error)} b={b} tx={tx}
        onTolak={() => { tutup(); setTinjau(false); reload(true); bukaTolak(1); }}
        onBeranda={() => nav('/sekolah')} onBatch={keBatch} />
    );
  }
  if (tinjau) {
    return (
      <Tinjau alur={alur} b={b} k={k} n={n} alasan={alasan} catatan={catatan.trim()} pencatat={pencatat} tx={tx} foto={alur === 'sajikan' ? null : foto}
        onKonfirmasi={konfirmasi} onCoba={ulangi} onUbah={ubahIsian} />
    );
  }

  // ---------------------------------------------------------------- detail
  let bilah = null;
  if (boleh.terima) {
    bilah = (
      <BilahAksi bahaya={lewat} petunjuk={lewat
        ? `Batas ${teksBatas()} sudah lewat. Catat penerimaan dulu, lalu catat penolakan.`
        : 'Hitung porsi yang tiba sebelum mencatat penerimaan.'}>
        <button type="button" className="btn primary" onClick={bukaTerima}>Terima batch</button>
      </BilahAksi>
    );
  } else if (boleh.sajikanTerkunci) {
    bilah = (
      <BilahAksi bahaya petunjuk={<span id="ket-sajikan">Batas {teksBatas()} sudah lewat, jadi Sajikan tidak tersedia.</span>}>
        <button type="button" className="btn" disabled aria-describedby="ket-sajikan">Sajikan</button>
        <button type="button" className="btn danger-solid" onClick={() => bukaTolak(1)}>Catat penolakan</button>
      </BilahAksi>
    );
  } else if (boleh.sajikan) {
    bilah = (
      <BilahAksi petunjuk="Cek kondisi fisik makanan sebelum memutuskan.">
        <button type="button" className="btn danger" onClick={() => bukaTolak()}>Tolak batch</button>
        <button type="button" className="btn primary" onClick={bukaSajikan}>Sajikan</button>
      </BilahAksi>
    );
  } else if (b.status >= 4) {
    bilah = (
      <BilahAksi petunjuk="Ada keluhan setelah makan? Laporan tertaut ke riwayat batch ini.">
        <Link to={`/sekolah/lapor?kode=${b.kode}`} className="btn secondary"><Ikon n="flag" />Laporkan insiden</Link>
      </BilahAksi>
    );
  }

  return (
    <Halaman>
      <AppBar judul={`Batch ${b.kode}`} sub={`${b.dapur} → ${b.sekolah}`} kembali={kembali} />
      <div className={`content${bilah ? ' ber-bilah' : ''}`}>
        {error && <Pesan judul="Data belum diperbarui">{error.message} <button type="button" className="inline-action" onClick={() => reload()}>Coba lagi</button></Pesan>}
        <TataDetail
          utama={<>
            <Hero b={b} k={k} />
            {b.status <= 1 && <Pesan jenis="info" ikon="clock">Batch masih di {b.dapur}. Penerimaan dicatat saat kurir tiba di sekolah.</Pesan>}
            {b.jumlahInsiden > 0 && <Pesan jenis="warn" ikon="flag">{b.jumlahInsiden} laporan insiden tercatat untuk batch ini.</Pesan>}
            <InfoBatch b={b} sekolahku ringkas />
          </>}
          samping={<>
            <Riwayat b={b} k={k} pic />
            <FotoLapangan b={b} />
            <BuktiBatch kode={b.kode} />
          </>} />
      </div>
      {bilah}

      {lapisan === 'terima' && (
        <SheetTerima b={b} porsi={porsi} setPorsi={ubah(setPorsi)} foto={foto} setFoto={ubah(setFoto)} galat={galat} onTinjau={keTinjau} onBatal={() => setLapisan(null)} />
      )}
      {lapisan === 'sajikan' && (
        <SheetSajikan b={b} k={k} porsi={porsi} setPorsi={ubah(setPorsi)} cek={cek} setCek={ubah(setCek)} galat={galat}
          onTinjau={keTinjau} onBatal={() => setLapisan(null)} onTolak={() => bukaTolak(2)} />
      )}
      {lapisan === 'tolak' && (
        <SheetTolak b={b} k={k} alasan={alasan} setAlasan={ubah(setAlasan)} porsi={porsi} setPorsi={ubah(setPorsi)}
          catatan={catatan} setCatatan={setCatatan} foto={foto} setFoto={ubah(setFoto)} galat={galat} onTinjau={keTinjau} onBatal={() => setLapisan(null)} />
      )}
    </Halaman>
  );
}
