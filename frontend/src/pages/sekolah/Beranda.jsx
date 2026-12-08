// Beranda PIC sekolah (Figma 02): peringatan dini, pindai QR, batch yang perlu diterima, dan batch yang sudah
// diterima urut tenggat terdekat. Semua angka dan status dibaca dari kontrak; waktu memakai jam blockchain.
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useMuat, useSesi } from '../../lib/sesi.jsx';
import { durasiKata, jam } from '../../lib/format.js';
import { kelompokBeranda } from '../../lib/aturan.js';
import { Gambar, Halaman, ItemBatch, KepalaBeranda, Kosong, Pesan, Skeleton, TabBar, useKelayakan } from '../../components/ui.jsx';
import { bannerLewat, bannerMendekati, chevronKuning, chevronMerah, chevronPutih, ikonPindai, tombolLonceng, tombolLoncengTenang } from '../../components/aset.js';
import { TABS_SEKOLAH } from '../tabs.js';

const waktuTahap = (b, tahap) => b.riwayat.find((r) => r.tahap === tahap);

export default function BerandaSekolah() {
  const { klien, profil, detak } = useSesi();
  const nilaiK = useKelayakan();
  const { data, loading, error, reload } = useMuat(() => klien.daftarBatch({ sekolahId: profil.organisasiId }), [profil.organisasiId]);
  useEffect(() => { if (detak && detak % 2 === 0) reload(true); }, [detak]); // segarkan diam-diam tiap 30 detik

  const { datang, diterima, disiapkan, selesai, lewat, mendekati, utama } = kelompokBeranda((data || []).map((b) => ({ b, k: nilaiK(b) })));
  const nPeringatan = lewat.length + mendekati.length;

  // Lonceng mendahulukan batch yang sudah lewat batas, lalu yang mendekati batas.
  const lonceng = utama ? (
    <Link to={`/sekolah/batch/${utama.b.kode}`} className="lonceng" aria-label={`${nPeringatan} peringatan batas konsumsi. Buka batch ${utama.b.kode}`}>
      <Gambar src={tombolLonceng} w={44} />
    </Link>
  ) : (
    <span className="lonceng" role="img" aria-label="Tidak ada peringatan batas konsumsi"><Gambar src={tombolLoncengTenang} w={44} /></span>
  );

  return (
    <Halaman>
      <KepalaBeranda kanan={lonceng} />
      <div className="content beranda">
        {(lewat.length > 0 || mendekati.length > 0) && (
          <div className="banner-tumpuk" role="region" aria-label="Peringatan batas konsumsi">
            {lewat.map(({ b, k }) => (
              <Link key={b.id} to={`/sekolah/batch/${b.kode}`} className="banner bad">
                <Gambar src={bannerLewat} w={36} />
                <span className="grow"><b>{b.kode} lewat batas {durasiKata(k.lewat)}</b><span>Jangan disajikan. Catat penolakan.</span></span>
                <Gambar src={chevronMerah} w={8} h={16} />
              </Link>
            ))}
            {mendekati.map(({ b, k }) => (
              <Link key={b.id} to={`/sekolah/batch/${b.kode}`} className="banner warn">
                <Gambar src={bannerMendekati} w={36} />
                <span className="grow"><b>{b.kode} tersisa {durasiKata(k.sisa)}</b><span>Sajikan sekarang atau tolak batch.</span></span>
                <Gambar src={chevronKuning} w={8} h={16} />
              </Link>
            ))}
          </div>
        )}

        <Link to="/sekolah/pindai" className="tombol-pindai">
          <Gambar src={ikonPindai} w={44} />
          <span className="grow"><b>Pindai QR batch</b><span>Saat makanan tiba · atau ketik kode</span></span>
          <Gambar src={chevronPutih} w={8} h={16} />
        </Link>

        {loading && !data && <Skeleton n={3} teks="Memuat batch sekolah dari blockchain…" />}
        {error && (
          <Pesan judul={data ? 'Data belum diperbarui' : 'Batch belum bisa dimuat'}>
            {error.message} <button type="button" className="inline-action" onClick={() => reload()}>Coba lagi</button>
          </Pesan>
        )}

        {data && (
          <div className="kolom-dua">
            <section aria-labelledby="h-datang">
              <div className="sec-h"><h2 id="h-datang">Perlu diterima · {datang.length}</h2><span className="sec-sub">kurir dalam perjalanan</span></div>
              {datang.length ? (
                <div className="list">
                  {datang.map(({ b, k }) => {
                    const ambil = waktuTahap(b, 'Diambil kurir');
                    return <ItemBatch key={b.id} b={b} k={k} ke={`/sekolah/batch/${b.kode}`} meta={`${b.porsi} porsi · diambil ${ambil?.oleh} pukul ${jam(ambil?.waktu)}`} />;
                  })}
                </div>
              ) : <Kosong ikon="truck" judul="Tidak ada batch di perjalanan">Batch muncul di sini setelah kurir mencatat pengambilan di dapur.</Kosong>}
            </section>

            <section aria-labelledby="h-diterima">
              <div className="sec-h"><h2 id="h-diterima">Sudah diterima · {diterima.length}</h2><span className="sec-sub">urut tenggat terdekat</span></div>
              {diterima.length ? (
                <div className="list">
                  {diterima.map(({ b, k }) => (
                    <ItemBatch key={b.id} b={b} k={k} ke={`/sekolah/batch/${b.kode}`} meta={`${b.porsiDiterima} porsi · diterima ${jam(waktuTahap(b, 'Diterima sekolah')?.waktu)}`} />
                  ))}
                </div>
              ) : <Kosong judul="Belum ada batch menunggu keputusan">Setelah penerimaan dicatat, batch tampil di sini sampai disajikan atau ditolak.</Kosong>}
            </section>
          </div>
        )}

        {disiapkan.length > 0 && (
          <section aria-labelledby="h-siap">
            <div className="sec-h"><h2 id="h-siap">Sedang disiapkan dapur · {disiapkan.length}</h2><span className="sec-sub">belum diambil kurir</span></div>
            <div className="list">
              {disiapkan.map(({ b, k }) => <ItemBatch key={b.id} b={b} k={k} ke={`/sekolah/batch/${b.kode}`} meta={`${b.porsi} porsi · ${b.dapur}`} />)}
            </div>
          </section>
        )}

        {selesai.length > 0 && (
          <Link to="/sekolah/riwayat" className="btn secondary block">Lihat {selesai.length} batch selesai di Riwayat</Link>
        )}
      </div>
      <TabBar items={TABS_SEKOLAH} />
    </Halaman>
  );
}
