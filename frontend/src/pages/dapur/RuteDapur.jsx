import { Route, Routes, useParams, useSearchParams } from 'react-router-dom';
import Profil from '../Profil.jsx';
import { TABS_DAPUR } from '../tabs.js';
import BerandaDapur from './Beranda.jsx';
import BatchBaru from './BatchBaru.jsx';
import DetailDapur from './Detail.jsx';
import RencanaDapur from './Rencana.jsx';
import RencanaBaru from './RencanaBaru.jsx';
import RiwayatDapur from './Riwayat.jsx';

function DetailPerKode() {
  const { kode } = useParams();
  return <DetailDapur key={kode} />;
}

// Form dibuat ulang saat rencananya berganti, mis. dari form berisi rencana ke tab Batch baru yang kosong.
function BatchBaruPerRencana() {
  const [param] = useSearchParams();
  return <BatchBaru key={param.get('rencana') || 'kosong'} />;
}

export default function RuteDapur() {
  return (
    <Routes>
      <Route index element={<BerandaDapur />} />
      <Route path="baru" element={<BatchBaruPerRencana />} />
      <Route path="rencana" element={<RencanaDapur />} />
      <Route path="rencana/baru" element={<RencanaBaru />} />
      <Route path="riwayat" element={<RiwayatDapur />} />
      <Route path="batch/:kode" element={<DetailPerKode />} />
      <Route path="profil" element={<Profil tabs={TABS_DAPUR} />} />
    </Routes>
  );
}
