import { Route, Routes, useParams } from 'react-router-dom';
import Profil from '../Profil.jsx';
import { TABS_SEKOLAH } from '../tabs.js';
import BerandaSekolah from './Beranda.jsx';
import PindaiSekolah from './Pindai.jsx';
import DetailSekolah from './Detail.jsx';
import RiwayatSekolah from './Riwayat.jsx';
import LaporSekolah from './Lapor.jsx';

/** Satu instance per kode batch: isian dan status transaksi batch lain tidak terbawa saat kode di URL berganti. */
function DetailPerKode() {
  const { kode } = useParams();
  return <DetailSekolah key={kode} />;
}

export default function RuteSekolah() {
  return (
    <Routes>
      <Route index element={<BerandaSekolah />} />
      <Route path="pindai" element={<PindaiSekolah />} />
      <Route path="batch/:kode" element={<DetailPerKode />} />
      <Route path="riwayat" element={<RiwayatSekolah />} />
      <Route path="lapor" element={<LaporSekolah />} />
      <Route path="profil" element={<Profil tabs={TABS_SEKOLAH} />} />
    </Routes>
  );
}
