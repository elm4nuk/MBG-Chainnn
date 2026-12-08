// Pindai QR batch untuk PIC sekolah (Figma 03 dan 16). Kode yang tidak terdaftar atau batch milik sekolah lain
// ditolak di layar ini, sebelum detail batch dibuka.
import { useNavigate } from 'react-router-dom';
import { useSesi } from '../../lib/sesi.jsx';
import { Halaman } from '../../components/ui.jsx';
import { PemindaiQR, periksaKodeBatch } from '../../components/Qr.jsx';

export default function PindaiSekolah() {
  const { klien, profil } = useSesi();
  const nav = useNavigate();

  const buka = async (kode) => {
    const { batch, galat } = await periksaKodeBatch(klien, kode, { sekolahId: profil.organisasiId });
    if (galat) return galat;
    nav(`/sekolah/batch/${batch.kode}`);
    return null;
  };

  return (
    <Halaman gelap>
      <PemindaiQR judul="Pindai QR batch" kembali="/sekolah" onKode={buka} />
    </Halaman>
  );
}
