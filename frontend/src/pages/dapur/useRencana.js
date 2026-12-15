import { useState } from 'react';
import { useSesi } from '../../lib/sesi.jsx';
import { bacaRencana, kunciRencana, tulisRencana } from '../../lib/rencana.js';

/** Rencana dapur yang login. simpan(ubah) membaca ulang isi terbaru dulu, supaya perubahan dari tab lain tidak tertimpa. */
export function useRencana() {
  const { kontrak, profil } = useSesi();
  const kunci = kunciRencana(kontrak, profil.organisasiId);
  const [daftar, setDaftar] = useState(() => bacaRencana(kunci));
  const simpan = (ubah) => {
    const baru = ubah(bacaRencana(kunci));
    const ok = tulisRencana(kunci, baru);
    if (ok) setDaftar(baru);
    return ok;
  };
  return { daftar, simpan };
}
export const GAGAL_SIMPAN = 'Browser ini menolak menyimpan rencana. Matikan mode privat atau kosongkan penyimpanan, lalu coba lagi.';
