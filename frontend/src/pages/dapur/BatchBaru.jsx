// Daftarkan batch baru (UC-01): satu batch untuk satu sekolah tujuan.
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMuat, useSesi, useTx } from '../../lib/sesi.jsx';
import { AppBar, Galat, Halaman, Overlay, Pesan, Skeleton, Stepper, TabBar } from '../../components/ui.jsx';
import TxLayar from '../../components/TxLayar.jsx';
import { tanggal, teksBatas } from '../../lib/format.js';
import { detikDariIso } from '../../lib/rencana.js';
import { TABS_DAPUR } from '../tabs.js';
import { useRencana } from './useRencana.js';

export default function BatchBaru() {
  const { klien, profil } = useSesi();
  const nav = useNavigate();
  const { data: org, loading, error } = useMuat(() => klien.daftarOrganisasi(), []);
  const { tx, jalankan, ulangi, tutup } = useTx();
  // Dibuka dari halaman Rencana (?rencana=id): isian diambil dari rencana itu dan masih bisa diubah.
  const { daftar, simpan } = useRencana();
  const [param] = useSearchParams();
  const rencana = daftar.find((r) => r.id === param.get('rencana'));
  const [sekolah, setSekolah] = useState(rencana ? String(rencana.sekolahId) : '');
  const [menu, setMenu] = useState(rencana?.menu || '');
  const [porsi, setPorsi] = useState(rencana ? String(rencana.porsi) : '120');
  const [galat, setGalat] = useState({});
  const [tinjau, setTinjau] = useState(false);
  const daftarSekolah = (org || []).filter((o) => o.jenis === 3);
  const tujuan = daftarSekolah.find((o) => String(o.id) === sekolah);

  const idBatch = tx?.bukti?.event?.BatchDidaftarkan?.id;
  const kode = idBatch ? `B-${String(idBatch).padStart(4, '0')}` : '';
  // Batch sudah tercatat: tandai rencananya (dengan isian akhir) supaya tidak dibuat dua kali.
  useEffect(() => {
    if (kode && rencana) simpan((d) => d.map((r) => (r.id === rencana.id ? { ...r, kodeBatch: kode, sekolahId: tujuan.id, sekolah: tujuan.nama, menu: menu.trim(), porsi: parseInt(porsi, 10) } : r)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kode]);

  if (tx) {
    return (
      <Halaman>
        <TxLayar tx={tx}
          teks={{ menunggu: 'Mendaftarkan batch…', tercatat: `Batch ${kode} terdaftar`, ditolak: 'Pendaftaran ditolak sistem',
            pesan: `${porsi} porsi untuk ${tujuan?.nama}. Cetak label QR dan tempel pada wadah sebelum diserahkan ke kurir.` }}
          labelSelesai="Lihat label QR" onSelesai={() => nav(`/dapur/batch/${kode}`, { replace: true })}
          onKembali={tutup} onUlang={ulangi} />
      </Halaman>
    );
  }

  const periksa = (e) => {
    e.preventDefault();
    const g = {};
    if (!tujuan) g.sekolah = 'Pilih sekolah tujuan.';
    if (menu.trim().length < 3) g.menu = 'Isi menu batch.';
    const n = parseInt(porsi, 10) || 0;
    if (n < 1) g.porsi = 'Jumlah porsi minimal 1.';
    if (n > 5000) g.porsi = 'Jumlah porsi terlalu besar untuk satu batch.';
    setGalat(g);
    if (!Object.keys(g).length) setTinjau(true);
  };

  return (
    <Halaman>
      <AppBar judul="Batch baru" sub={profil.organisasi} kembali={rencana ? '/dapur/rencana' : '/dapur'} />
      <div className="content sempit">
        {loading && <Skeleton n={1} teks="Memuat daftar sekolah…" />}
        {error && <Pesan>{error.message}</Pesan>}
        {rencana && <Pesan jenis="info" ikon="kalender">Diisi dari rencana {tanggal(detikDariIso(rencana.tanggal))}. Periksa lagi sebelum didaftarkan.</Pesan>}
        {org && (
          <form className="card form" onSubmit={periksa} noValidate>
            <div className="field">
              <label htmlFor="sekolah">Sekolah tujuan *</label>
              <select id="sekolah" value={sekolah} onChange={(e) => setSekolah(e.target.value)} aria-invalid={!!galat.sekolah || undefined}>
                <option value="">Pilih sekolah…</option>
                {daftarSekolah.map((o) => <option key={o.id} value={o.id}>{o.nama}</option>)}
              </select>
              {galat.sekolah && <Galat>{galat.sekolah}</Galat>}
            </div>
            <div className="field">
              <label htmlFor="menu">Menu *</label>
              <input id="menu" value={menu} onChange={(e) => setMenu(e.target.value)} placeholder="Nasi, ayam teriyaki, tumis buncis, pisang" maxLength={120} aria-invalid={!!galat.menu || undefined} />
              {galat.menu && <Galat>{galat.menu}</Galat>}
            </div>
            <div className="field">
              <label htmlFor="porsi">Jumlah porsi *</label>
              <Stepper id="porsi" label="porsi" min={1} value={porsi} onChange={(v) => setPorsi(String(v))} invalid={!!galat.porsi} />
              {galat.porsi ? <Galat>{galat.porsi}</Galat> : <p className="help">Sesuai jumlah siswa penerima di sekolah tujuan.</p>}
            </div>
            <button type="submit" className="btn primary block">Tinjau batch</button>
          </form>
        )}
        <Pesan jenis="info" ikon="clock">Batas {teksBatas()} belum berjalan saat batch didaftarkan. Hitungan dimulai ketika Anda mencatat selesai masak.</Pesan>
      </div>
      <TabBar items={TABS_DAPUR} />

      {tinjau && (
        <Overlay jenis="dialog" label="Tinjau batch">
          <h2>Tinjau batch baru</h2>
          <dl className="kv">
            <dt>Sekolah tujuan</dt><dd>{tujuan.nama}</dd>
            <dt>Menu</dt><dd>{menu.trim()}</dd>
            <dt>Porsi</dt><dd>{parseInt(porsi, 10)} porsi</dd>
            <dt>Dapur</dt><dd>{profil.organisasi}</dd>
          </dl>
          <p className="warn-line">Data batch tercatat permanen di blockchain.</p>
          <div className="row">
            <button type="button" className="btn secondary" onClick={() => setTinjau(false)}>Ubah</button>
            <button type="button" className="btn primary" onClick={() => { setTinjau(false); jalankan((opsi) => klien.daftarkanBatch(tujuan.id, menu.trim(), parseInt(porsi, 10), opsi)); }}>Daftarkan</button>
          </div>
        </Overlay>
      )}
    </Halaman>
  );
}
