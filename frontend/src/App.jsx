import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { SesiProvider, useSesi } from './lib/sesi.jsx';
import { berandaUntuk } from './lib/format.js';
import { AppBar, Halaman, Ikon, Skeleton } from './components/ui.jsx';
import Masuk from './pages/Masuk.jsx';
import RuteSekolah from './pages/sekolah/RuteSekolah.jsx';
import RuteDapur from './pages/dapur/RuteDapur.jsx';
import RuteKurir from './pages/kurir/RuteKurir.jsx';
import RutePuskesmas from './pages/puskesmas/RutePuskesmas.jsx';
import RuteAdmin from './pages/admin/RuteAdmin.jsx';
import Verifikasi from './pages/publik/Verifikasi.jsx';
import Pantau from './pages/publik/Pantau.jsx';
import TataLetak from './components/TataLetak.jsx';
import { NAV_PUBLIK, TABS_ADMIN, TABS_DAPUR, TABS_KURIR, TABS_PUSKESMAS, TABS_SEKOLAH } from './pages/tabs.js';

function Gangguan() {
  const { status, coba, pesan } = useSesi();
  const belum = status === 'belumDeploy';
  const demoBrowser = import.meta.env.MODE === 'pages';
  const testnet = import.meta.env.MODE === 'testnet';
  return (
    <Halaman>
      <AppBar judul="MBG-Chain" sub="Jejak makan bergizi, dari dapur ke kelas" />
      <div className="status-wrap" role="alert">
        <div className="badge-big bad"><Ikon n={belum ? 'info' : 'x'} /></div>
        <h2>{belum ? 'Kontrak belum di-deploy' : 'Tidak terhubung ke jaringan'}</h2>
        <p>{testnet
          ? `Relayer demo atau RPC Sepolia sedang tidak menjawab${pesan ? ` (${pesan})` : ''}. Tunggu sebentar lalu tekan Coba lagi.`
          : demoBrowser
          ? `Blockchain demo di browser gagal disiapkan${pesan ? `: ${pesan}` : '.'} Muat ulang halaman untuk mencoba lagi.`
          : belum
            ? 'Jalankan npm run chain, lalu npm run deploy dan npm run seed di folder proyek, kemudian muat ulang halaman ini.'
            : 'Node blockchain di 127.0.0.1:8545 tidak menjawab atau kontrak tidak ditemukan. Pastikan npm run chain masih berjalan.'}</p>
      </div>
      <div className="actions aksi-tx"><div className="aksi-tombol"><button type="button" className="btn primary" onClick={coba}><Ikon n="refresh" />Coba lagi</button></div></div>
    </Halaman>
  );
}

function Siap({ children }) {
  const { status, pesan } = useSesi();
  if (status === 'memuat') return <Halaman><AppBar judul="MBG-Chain" /><div className="content"><Skeleton n={3} teks={pesan || 'Menghubungkan ke jaringan MBG-Chain…'} /></div></Halaman>;
  if (status !== 'siap') return <Gangguan />;
  return children;
}

/** Halaman khusus peran tertentu. Peran dibaca dari smart contract saat masuk. */
function Wajib({ jenis, admin, items, peran, children }) {
  const { profil } = useSesi();
  if (!profil) return <Navigate to="/masuk" replace />;
  const cocok = admin ? profil.admin : !profil.admin && profil.jenis === jenis;
  if (!cocok) return <Navigate to={berandaUntuk(profil)} replace />;
  return <TataLetak items={items} peran={peran}>{children}</TataLetak>;
}

/** Halaman publik memakai kerangka yang sama; petugas yang sudah masuk mendapat tautan kembali ke berandanya. */
function Publik({ children }) {
  const { profil } = useSesi();
  const items = profil
    ? [{ ke: berandaUntuk(profil), ikon: 'home', label: 'Beranda saya' }, ...NAV_PUBLIK.slice(0, 2)]
    : NAV_PUBLIK;
  return <TataLetak items={items} peran={profil ? profil.peran : 'Akses publik'}>{children}</TataLetak>;
}

function Awal() {
  const { profil } = useSesi();
  return <Navigate to={profil ? berandaUntuk(profil) : '/masuk'} replace />;
}

function GulirKeAtas() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

export default function App() {
  return (
    <HashRouter>
      <SesiProvider>
        <GulirKeAtas />
        <Siap>
          <Routes>
            <Route path="/masuk" element={<Masuk />} />
            <Route path="/verifikasi" element={<Publik><Verifikasi /></Publik>} />
            <Route path="/verifikasi/:kode" element={<Publik><Verifikasi /></Publik>} />
            <Route path="/pantau" element={<Publik><Pantau /></Publik>} />
            <Route path="/sekolah/*" element={<Wajib jenis={3} items={TABS_SEKOLAH} peran="PIC sekolah"><RuteSekolah /></Wajib>} />
            <Route path="/dapur/*" element={<Wajib jenis={1} items={TABS_DAPUR} peran="Petugas dapur SPPG"><RuteDapur /></Wajib>} />
            <Route path="/kurir/*" element={<Wajib jenis={2} items={TABS_KURIR} peran="Kurir"><RuteKurir /></Wajib>} />
            <Route path="/puskesmas/*" element={<Wajib jenis={4} items={TABS_PUSKESMAS} peran="Petugas Puskesmas"><RutePuskesmas /></Wajib>} />
            <Route path="/admin/*" element={<Wajib admin items={TABS_ADMIN} peran="Admin BGN"><RuteAdmin /></Wajib>} />
            <Route path="*" element={<Awal />} />
          </Routes>
        </Siap>
      </SesiProvider>
    </HashRouter>
  );
}
