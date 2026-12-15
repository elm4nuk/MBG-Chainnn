// Susun rencana untuk satu tanggal: satu menu, porsi per sekolah sudah diisi saran dari rekap. Porsi 0 = tidak dikirimi.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMuat, useSesi } from '../../lib/sesi.jsx';
import { angkaID } from '../../lib/format.js';
import { batchDariRencana, menuPernah, periksaRencana, rekapSekolah, tanggalIso } from '../../lib/rencana.js';
import { AppBar, Galat, Halaman, Pesan, Skeleton, Stepper, TabBar } from '../../components/ui.jsx';
import { TABS_DAPUR } from '../tabs.js';
import { GAGAL_SIMPAN, useRencana } from './useRencana.js';

const angka = (v) => parseInt(v, 10) || 0;

export default function RencanaBaru() {
  const { klien, profil, sekarang } = useSesi();
  const nav = useNavigate();
  const { daftar, simpan } = useRencana();
  const { data, loading, error, reload } = useMuat(async () => {
    const [batch, org] = await Promise.all([klien.daftarBatch({ dapurId: profil.organisasiId }), klien.daftarOrganisasi()]);
    return { batch, rekap: rekapSekolah(batch, org.filter((o) => o.jenis === 3)), menu: menuPernah(batch) };
  }, [profil.organisasiId]);
  const hariIni = tanggalIso(sekarang());
  const [tgl, setTgl] = useState(() => tanggalIso(sekarang(), 1));
  const [menu, setMenu] = useState('');
  const [porsi, setPorsi] = useState({}); // hanya yang diubah pengguna; selain itu memakai saran
  const [galat, setGalat] = useState({});

  const nilai = (x) => porsi[x.id] ?? String(x.saran);
  const rekap = data?.rekap || [];
  const total = rekap.reduce((n, x) => n + angka(nilai(x)), 0);
  const sudahAda = (id) => daftar.filter((r) => r.sekolahId === id && r.tanggal === tgl && !batchDariRencana(r, data?.batch));

  const kirim = (e) => {
    e.preventDefault();
    const isi = rekap.map((x) => ({ sekolahId: x.id, sekolah: x.nama, menu: menu.trim(), porsi: angka(nilai(x)), tanggal: tgl })).filter((r) => r.porsi > 0);
    const { menu: gMenu, tanggal: gTanggal } = periksaRencana({ menu, porsi: 1, tanggal: tgl }, hariIni);
    const g = { menu: gMenu, tanggal: gTanggal };
    if (!isi.length) g.umum = 'Isi porsi untuk minimal satu sekolah.';
    for (const r of isi) { const p = periksaRencana(r, hariIni).porsi; if (p) g[r.sekolahId] = p; }
    if (!Object.values(g).some(Boolean)) {
      const cap = Date.now().toString(36);
      if (simpan((d) => [...d, ...isi.map((r) => ({ ...r, id: `${cap}-${r.sekolahId}` }))])) { nav('/dapur/rencana', { replace: true }); return; }
      g.umum = GAGAL_SIMPAN;
    }
    setGalat(g);
  };

  return (
    <Halaman>
      <AppBar judul="Susun rencana" sub={profil.organisasi} kembali="/dapur/rencana" />
      <div className="content sempit">
        {loading && !data && <Skeleton n={2} teks="Menghitung saran porsi dari blockchain…" />}
        {error && <Pesan>{error.message} <button type="button" className="inline-action" onClick={() => reload()}>Coba lagi</button></Pesan>}
        {data && (
          <form className="card form" onSubmit={kirim} noValidate>
            <div className="field">
              <label htmlFor="r-tanggal">Tanggal masak *</label>
              <input id="r-tanggal" type="date" min={hariIni} value={tgl} onChange={(e) => setTgl(e.target.value)} aria-invalid={!!galat.tanggal || undefined} />
              {galat.tanggal && <Galat>{galat.tanggal}</Galat>}
            </div>
            <div className="field">
              <label htmlFor="r-menu">Menu *</label>
              <input id="r-menu" list="menu-pernah" autoComplete="off" value={menu} maxLength={120} onChange={(e) => setMenu(e.target.value)} placeholder="Nasi, ayam teriyaki, tumis buncis, pisang" aria-invalid={!!galat.menu || undefined} />
              <datalist id="menu-pernah">{data.menu.map((m) => <option key={m} value={m} />)}</datalist>
              {galat.menu ? <Galat>{galat.menu}</Galat> : <p className="help">Dipakai untuk semua sekolah. Bisa diubah per sekolah setelah disimpan.</p>}
            </div>
            <fieldset className="porsi-sekolah">
              <legend>Porsi per sekolah</legend>
              {rekap.map((x) => (
                <div className="field" key={x.id}>
                  <label htmlFor={`r-porsi-${x.id}`}>{x.nama}</label>
                  <Stepper id={`r-porsi-${x.id}`} kecil label={`porsi ${x.nama}`} value={nilai(x)} onChange={(v) => setPorsi({ ...porsi, [x.id]: String(v) })} invalid={!!galat[x.id]} />
                  {galat[x.id] ? <Galat>{galat[x.id]}</Galat> : (
                    <p className="help">{x.contoh ? `Saran ${x.saran}: tertinggi disajikan dari ${x.contoh} batch terakhir` : x.terakhir ? `Saran ${x.saran}: porsi batch terakhir` : 'Belum pernah dikirimi batch'}. Isi 0 kalau tidak dikirimi.</p>
                  )}
                  {sudahAda(x.id).length > 0 && <p className="help peringatan">Tanggal ini sudah punya rencana {sudahAda(x.id).map((r) => r.porsi).join(' + ')} porsi. Rencana baru akan ditambahkan, bukan menggantikan.</p>}
                </div>
              ))}
            </fieldset>
            <p className="saran"><span>Total yang dimasak</span><b>{angkaID(total)} porsi</b></p>
            {galat.umum && <Galat>{galat.umum}</Galat>}
            <button type="submit" className="btn primary block">Simpan rencana</button>
          </form>
        )}
      </div>
      <TabBar items={TABS_DAPUR} />
    </Halaman>
  );
}
