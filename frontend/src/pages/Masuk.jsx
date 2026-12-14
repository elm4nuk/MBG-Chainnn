// Masuk petugas (Figma 01): ID petugas + kata sandi, akun demo sebagai chip, dan dua pintu tanpa login.
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useSesi } from '../lib/sesi.jsx';
import { SEBUTAN_PERAN, berandaUntuk, diTestnet, namaDepan, teksBatas } from '../lib/format.js';
import { Galat, Gambar, InfoJaringan, Pesan } from '../components/ui.jsx';
import { ikonPantau, ikonVerifikasi, logo } from '../components/aset.js';

const SANDI_DEMO = 'mbgchain';
// jenis organisasi → urutan tampil chip akun demo: satu akun per peran lapangan lebih dulu (sekolah, dapur, kurir)
const URUT_JENIS = [3, 1, 2, 4];

export default function Masuk() {
  const { klien, profil, masuk, akunDemo, kontrak } = useSesi();
  const nav = useNavigate();
  const [id, setId] = useState('');
  const [sandi, setSandi] = useState('');
  const [lihat, setLihat] = useState(false);
  const [semuaChip, setSemuaChip] = useState(false);
  const [galat, setGalat] = useState(null);
  const [proses, setProses] = useState(false);
  const [jenisOrg, setJenisOrg] = useState(null); // organisasiId → jenis, dibaca dari kontrak untuk label chip

  useEffect(() => {
    if (!klien || !akunDemo) return undefined;
    let batal = false;
    klien.daftarOrganisasi()
      .then((org) => { if (!batal) setJenisOrg(Object.fromEntries(org.map((o) => [o.id, o.jenis]))); })
      .catch(() => { if (!batal) setJenisOrg({}); }); // label chip memakai nama organisasi bila daftar gagal dibaca
    return () => { batal = true; };
  }, [klien, akunDemo]);

  if (profil) return <Navigate to={berandaUntuk(profil)} replace />;

  const semua = akunDemo && jenisOrg ? [...akunDemo.petugas, { ...akunDemo.admin, admin: true }] : [];
  const kenal = akunDemo ? [...akunDemo.petugas, akunDemo.admin] : [];
  const jenis = (a) => (a.admin ? 9 : jenisOrg?.[a.organisasiId] || 0);
  const sebutan = (a) => (a.admin ? 'Admin BGN' : SEBUTAN_PERAN[jenis(a)] || a.organisasi);
  // satu akun per peran lapangan di depan, sisanya di balik "+N lainnya"
  const depan = URUT_JENIS.slice(0, 3).map((j) => semua.find((a) => jenis(a) === j)).filter(Boolean);
  const utama = depan.length === 3 ? depan : semua.slice(0, 3);
  const lain = semua.filter((a) => !utama.includes(a));

  const cariAkun = (masukan) => {
    const t = masukan.trim();
    if (/^0x[0-9a-fA-F]{40}$/.test(t)) return t;
    return kenal.find((a) => a.id.toLowerCase() === t.toLowerCase())?.akun || null;
  };

  const kirim = async (e) => {
    e.preventDefault();
    setGalat(null);
    if (!id.trim()) { setGalat({ field: 'id', teks: 'Isi ID petugas.' }); return; }
    const akun = cariAkun(id);
    if (!akun) { setGalat({ field: 'id', teks: 'ID petugas tidak dikenal. Periksa lagi atau hubungi admin BGN.' }); return; }
    if (sandi !== SANDI_DEMO) { setGalat({ field: 'sandi', teks: 'Kata sandi salah.' }); return; }
    setProses(true);
    try {
      const p = await masuk(akun);
      nav(berandaUntuk(p), { replace: true });
    } catch (err) {
      setGalat({ field: 'id', teks: err.jenis === 'jaringan' ? err.message : 'Akun ini belum terdaftar atau sudah dinonaktifkan admin BGN.' });
      setProses(false);
    }
  };

  const chip = (a) => (
    <li key={a.id}>
      <button type="button" className="chip-akun" aria-pressed={id.trim().toLowerCase() === a.id.toLowerCase()}
        onClick={() => { setId(a.id); setSandi(SANDI_DEMO); setGalat(null); }}>
        {namaDepan(a.nama)} · {sebutan(a)}
      </button>
    </li>
  );

  return (
    <div className="masuk">
      <div className="masuk-latar" aria-hidden="true" />
      <main className="masuk-isi">
        <header className="brand">
          <Gambar src={logo} w={56} />
          <div><p className="brand-nama">MBG-Chain</p><p className="brand-ket">Jejak makan bergizi, dari dapur ke kelas</p></div>
        </header>

        <section className="masuk-kartu" aria-labelledby="judul-masuk">
          <div>
            <h1 id="judul-masuk">Masuk sebagai petugas</h1>
            <p className="masuk-sub">Area kerja terbuka sesuai peran akunmu.</p>
          </div>
          {kontrak?.jaringan === 'demo browser' && (
            <Pesan jenis="info" ikon="info">Mode demo: blockchain berjalan di browser ini. Transaksi sungguhan dicatat smart contract, tetapi data kembali ke awal saat halaman dimuat ulang.</Pesan>
          )}
          {diTestnet(kontrak) && (
            <Pesan jenis="info" ikon="info" judul="Demo bersama di testnet Sepolia">Batas konsumsi dipercepat jadi {teksBatas()} (aturan asli BGN 4 jam). Semua penguji melihat data yang sama, dan setiap pencatatan butuh ±15–30 detik menunggu blok. Jangan isi data pribadi asli. Akun Admin BGN hanya bisa melihat data.</Pesan>
          )}
          <form className="form" onSubmit={kirim} noValidate>
            <div className="field">
              <label htmlFor="pid">ID petugas</label>
              <input id="pid" className={`mono-input${galat?.field === 'id' ? ' invalid' : ''}`} autoComplete="username" autoCapitalize="characters" spellCheck={false}
                value={id} onChange={(e) => setId(e.target.value)} aria-invalid={galat?.field === 'id' || undefined} aria-describedby={galat?.field === 'id' ? 'g-id' : undefined} />
              {galat?.field === 'id' && <div id="g-id"><Galat>{galat.teks}</Galat></div>}
            </div>
            <div className="field">
              <label htmlFor="pw">Kata sandi</label>
              <div className={`sandi${galat?.field === 'sandi' ? ' invalid' : ''}`}>
                <input id="pw" type={lihat ? 'text' : 'password'} autoComplete="current-password" value={sandi} onChange={(e) => setSandi(e.target.value)}
                  aria-invalid={galat?.field === 'sandi' || undefined} aria-describedby={galat?.field === 'sandi' ? 'g-pw' : undefined} />
                <button type="button" className="sandi-lihat" aria-pressed={lihat} aria-controls="pw" onClick={() => setLihat(!lihat)}>{lihat ? 'Sembunyikan' : 'Tampilkan'}</button>
              </div>
              {galat?.field === 'sandi' && <div id="g-pw"><Galat>{galat.teks}</Galat></div>}
            </div>
            <button type="submit" className="btn primary block" disabled={proses}>{proses ? 'Memeriksa akun…' : 'Masuk'}</button>
          </form>

          {semua.length > 0 && (
            <div className="akun-demo">
              <p id="ket-demo">Akun demo · kata sandi: {SANDI_DEMO}</p>
              <ul aria-labelledby="ket-demo">
                {utama.map(chip)}
                {semuaChip && lain.map(chip)}
                {lain.length > 0 && (
                  <li><button type="button" className="chip-akun" aria-expanded={semuaChip} onClick={() => setSemuaChip(!semuaChip)}>{semuaChip ? 'Lebih sedikit' : `+${lain.length} lainnya`}</button></li>
                )}
              </ul>
            </div>
          )}
        </section>

        <section className="tanpa-login" aria-labelledby="judul-publik">
          <h2 id="judul-publik">Tanpa login</h2>
          <div className="ubin-baris">
            <Link to="/verifikasi" className="ubin">
              <Gambar src={ikonVerifikasi} w={36} />
              <b>Verifikasi batch</b>
              <span>Untuk orang tua: pindai QR di wadah</span>
            </Link>
            <Link to="/pantau" className="ubin">
              <Gambar src={ikonPantau} w={36} />
              <b>Pantau batch</b>
              <span>Untuk pengawas BGN &amp; dinas kesehatan</span>
            </Link>
          </div>
        </section>
        <InfoJaringan />
      </main>
    </div>
  );
}
