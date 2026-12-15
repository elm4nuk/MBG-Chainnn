import { Route, Routes, useNavigate, useParams } from 'react-router-dom';
import Profil from '../Profil.jsx';
import { TABS_KURIR } from '../tabs.js';
import BerandaKurir from './Beranda.jsx';
import DetailKurir from './Detail.jsx';
import RiwayatKurir from './Riwayat.jsx';
import { Halaman } from '../../components/ui.jsx';
import { PemindaiQR, periksaKodeBatch } from '../../components/Qr.jsx';
import { useSesi } from '../../lib/sesi.jsx';

function PindaiKurir() {
  const nav = useNavigate();
  const { klien } = useSesi();
  return (
    <Halaman gelap>
      <PemindaiQR judul="Pindai QR untuk mengambil" kembali="/kurir" petunjuk="Arahkan kamera ke label QR pada wadah di dapur"
        onKode={async (kode) => {
          const { batch, galat } = await periksaKodeBatch(klien, kode);
          if (galat) return galat;
          nav(`/kurir/batch/${batch.kode}`);
          return null;
        }} />
    </Halaman>
  );
}

function DetailPerKode() {
  const { kode } = useParams();
  return <DetailKurir key={kode} />;
}

export default function RuteKurir() {
  return (
    <Routes>
      <Route index element={<BerandaKurir />} />
      <Route path="pindai" element={<PindaiKurir />} />
      <Route path="riwayat" element={<RiwayatKurir />} />
      <Route path="batch/:kode" element={<DetailPerKode />} />
      <Route path="profil" element={<Profil tabs={TABS_KURIR} />} />
    </Routes>
  );
}
