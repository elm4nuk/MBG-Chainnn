// Rencana batch dapur: daftar rencana per tanggal (tersimpan di browser ini) dan rekap per sekolah dari blockchain
// sebagai dasar porsi berikutnya.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMuat, useSesi } from '../../lib/sesi.jsx';
import { angkaID, tanggal } from '../../lib/format.js';
import { detikDariIso, kelompokRencana, periksaRencana, rekapSekolah, tanggalIso } from '../../lib/rencana.js';
import { AppBar, Chip, Galat, Halaman, Ikon, Kosong, Overlay, Pesan, Skeleton, Statistik, Stepper, TabBar } from '../../components/ui.jsx';
import { TABS_DAPUR } from '../tabs.js';
import { GAGAL_SIMPAN, useRencana } from './useRencana.js';

function SheetUbah({ r, hariIni, simpan, onTutup }) {
  const [menu, setMenu] = useState(r.menu);
  const [porsi, setPorsi] = useState(String(r.porsi));
  const [tgl, setTgl] = useState(r.tanggal);
  const [galat, setGalat] = useState({});
  const selesai = (ok) => { if (ok) onTutup(); else setGalat({ simpan: GAGAL_SIMPAN }); };
  const kirim = (e) => {
    e.preventDefault();
    const isi = { menu: menu.trim(), porsi: parseInt(porsi, 10) || 0, tanggal: tgl };
    const g = periksaRencana(isi, hariIni);
    setGalat(g);
    if (!Object.keys(g).length) selesai(simpan((d) => d.map((x) => (x.id === r.id ? { ...x, ...isi } : x))));
  };
  return (
    <Overlay onTutup={onTutup} label="Ubah rencana">
      <div className="sheet-kepala"><h2>Ubah rencana</h2><p className="sub">{r.sekolah}</p></div>
      <form className="form" onSubmit={kirim} noValidate>
        <div className="field">
          <label htmlFor="u-tanggal">Tanggal</label>
          <input id="u-tanggal" type="date" min={hariIni} value={tgl} onChange={(e) => setTgl(e.target.value)} aria-invalid={!!galat.tanggal || undefined} />
          {galat.tanggal && <Galat>{galat.tanggal}</Galat>}
        </div>
        <div className="field">
          <label htmlFor="u-menu">Menu</label>
          <input id="u-menu" value={menu} maxLength={120} onChange={(e) => setMenu(e.target.value)} aria-invalid={!!galat.menu || undefined} />
          {galat.menu && <Galat>{galat.menu}</Galat>}
        </div>
        <div className="field">
          <label htmlFor="u-porsi">Jumlah porsi</label>
          <Stepper id="u-porsi" kecil min={1} value={porsi} onChange={(v) => setPorsi(String(v))} invalid={!!galat.porsi} />
          {galat.porsi && <Galat>{galat.porsi}</Galat>}
        </div>
        {galat.simpan && <Galat>{galat.simpan}</Galat>}
        <div className="row">
          <button type="button" className="btn danger" onClick={() => selesai(simpan((d) => d.filter((x) => x.id !== r.id)))}>Hapus rencana</button>
          <button type="submit" className="btn primary">Simpan</button>
        </div>
      </form>
    </Overlay>
  );
}

function KartuRencana({ r, onUbah }) {
  return (
    <article className="card rencana">
      <div className="rencana-atas">
        <div className="grow"><h3>{r.sekolah}</h3><p className="rencana-menu">{r.menu}</p></div>
        <p className="rencana-porsi"><b>{angkaID(r.porsi)}</b> porsi</p>
      </div>
      {r.kodeBatch ? (
        <div className="rencana-aksi">
          <Chip nada="ok" ikon="check">Sudah jadi batch</Chip>
          <Link to={`/dapur/batch/${r.kodeBatch}`} state={{ dari: '/dapur/rencana' }} className="btn teks">Lihat {r.kodeBatch}</Link>
        </div>
      ) : (
        <div className="row">
          <button type="button" className="btn secondary sm" aria-label={`Ubah rencana ${r.sekolah}`} onClick={onUbah}>Ubah</button>
          <Link to={`/dapur/baru?rencana=${encodeURIComponent(r.id)}`} className="btn primary sm" aria-label={`Buat batch untuk ${r.sekolah}`}>Buat batch</Link>
        </div>
      )}
    </article>
  );
}

function Rekap({ rekap }) {
  const total = (f) => rekap.reduce((n, x) => n + x[f], 0);
  return (
    <section aria-labelledby="h-rekap">
      <div className="sec-h"><h2 id="h-rekap">Rekap per sekolah</h2><span className="sec-sub">semua batch dapur ini</span></div>
      <Statistik label="Rekap batch dapur" items={[
        { label: 'Porsi disajikan', nilai: angkaID(total('porsiDisajikan')), nada: 'ok', ket: `Dari ${total('disajikan')} batch` },
        { label: 'Porsi tidak tersaji', nilai: total('porsiDikirim') - total('porsiDisajikan'), nada: 'warn', ket: 'Selisih kirim dan saji' },
        { label: 'Batch ditolak', nilai: total('ditolak'), nada: 'bad', ket: 'Tidak dibagikan ke siswa' },
      ]} />
      <div className="list">
        {rekap.map((x) => (
          <article key={x.id} className="card rekap">
            <h3>{x.nama}</h3>
            {x.terakhir ? (
              <>
                <dl className="kv">
                  <dt>Batch terakhir</dt><dd>{x.terakhir.kode} · {x.terakhir.porsi} porsi</dd>
                  <dt>Disajikan</dt><dd>{x.disajikan ? `${angkaID(x.porsiDisajikan)} dari ${angkaID(x.porsiDikirim)} porsi · ${x.disajikan} batch` : 'Belum ada'}</dd>
                  <dt>Ditolak</dt><dd>{x.ditolak ? `${x.ditolak} batch` : 'Tidak ada'}</dd>
                </dl>
                <p className="saran"><span>Saran porsi berikutnya</span><b>{angkaID(x.saran)}</b></p>
              </>
            ) : <p className="help">Belum pernah dikirimi batch dari dapur ini.</p>}
          </article>
        ))}
      </div>
      <p className="help">Saran porsi diambil dari porsi tertinggi pada 3 batch terakhir yang disajikan. Kalau belum ada yang disajikan, dipakai porsi batch terakhir. Cocokkan lagi dengan jumlah siswa.</p>
    </section>
  );
}

export default function RencanaDapur() {
  const { klien, profil, sekarang } = useSesi();
  const { daftar, simpan } = useRencana();
  const [ubah, setUbah] = useState(null); // rencana yang sedang diubah
  const { data, loading, error, reload } = useMuat(async () => {
    const [batch, org] = await Promise.all([klien.daftarBatch({ dapurId: profil.organisasiId }), klien.daftarOrganisasi()]);
    return { batch, sekolah: org.filter((o) => o.jenis === 3) };
  }, [profil.organisasiId]);

  const hariIni = tanggalIso(sekarang());
  const besok = tanggalIso(sekarang(), 1);
  const kelompok = kelompokRencana(daftar, data?.batch, hariIni);
  const sebutan = (iso) => ({ [hariIni]: 'Hari ini · ', [besok]: 'Besok · ' }[iso] || '') + tanggal(detikDariIso(iso));

  return (
    <Halaman>
      <AppBar judul="Rencana batch" sub={profil.organisasi} />
      <div className="content">
        <div className="aksi-utama">
          <Link to="/dapur/rencana/baru" className="btn primary block"><Ikon n="plus" />Susun rencana</Link>
          <p className="help"><Ikon n="info" />Rencana hanya tersimpan di browser ini dan masih bisa diubah. Data baru tercatat permanen di blockchain setelah Anda memilih Buat batch.</p>
        </div>
        {kelompok.map((h) => (
          <section key={h.tanggal} aria-label={`Rencana ${sebutan(h.tanggal)}`}>
            <div className="sec-h"><h2>{sebutan(h.tanggal)}</h2><span className="sec-sub">{angkaID(h.porsi)} porsi · {h.isi.length} rencana</span></div>
            {h.terlewat && h.belum > 0 && <Pesan jenis="warn" ikon="clock">Tanggal ini sudah lewat dan {h.belum} rencana belum jadi batch. Ubah tanggalnya atau hapus.</Pesan>}
            <div className="list">{h.isi.map((r) => <KartuRencana key={r.id} r={r} onUbah={() => setUbah(r)} />)}</div>
          </section>
        ))}
        {!kelompok.length && <Kosong ikon="kalender" judul="Belum ada rencana">Susun menu dan porsi untuk besok. Porsinya sudah diisi saran dari rekap di bawah.</Kosong>}

        {loading && !data && <Skeleton n={2} teks="Menghitung rekap dari blockchain…" />}
        {error && <Pesan judul="Rekap belum bisa dimuat">{error.message} <button type="button" className="inline-action" onClick={() => reload()}>Coba lagi</button></Pesan>}
        {data && <Rekap rekap={rekapSekolah(data.batch, data.sekolah)} />}
      </div>
      <TabBar items={TABS_DAPUR} />
      {ubah && <SheetUbah r={ubah} hariIni={hariIni} simpan={simpan} onTutup={() => setUbah(null)} />}
    </Halaman>
  );
}
