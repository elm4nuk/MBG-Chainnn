// Skenario data demo untuk jaringan sungguhan (testnet Sepolia): jam TIDAK bisa dimajukan, jadi semua batch dibuat
// pada waktu nyata. Organisasi dan petugas sama dengan client/skenario-demo.js (seed lokal).
//
// Skenario bisa DILANJUTKAN kalau terputus: sebelum mengirim, keadaan kontrak dibaca dulu, lalu hanya transaksi yang
// belum ada yang dikirim. Dipakai oleh scripts/testnet-seed.js (Sepolia) dan scripts/testnet-perkiraan.js
// (menghitung gas di Hardhat lokal sebelum menghabiskan Sepolia ETH).
import { getAddress, parseEventLogs } from 'viem';
import { ADMIN_DEMO, ORGANISASI, PETUGAS_DEMO, unggahTanpaBerkas } from './skenario-demo.js';

const STATUS = { Terdaftar: 0, SelesaiMasak: 1, DalamPerjalanan: 2, Diterima: 3, Disajikan: 4, Ditolak: 5 };
const KONDISI_TIDAK_LAYAK = 2; // AlasanTolak.KondisiTidakLayak: sah kapan saja (alasan "lewat batas" butuh menunggu batas)

/**
 * Rencana batch. Batch B-0002 sengaja berhenti di "Diterima": setelah batas pendek demo (mis. 20 menit) lewat,
 * batch ini otomatis menjadi contoh "lewat batas" tanpa transaksi tambahan.
 * Langkah: masak (dapur), ambil (kurir), terima (PIC, porsi), sajikan/tolak (PIC), insiden (daftar pelapor).
 */
export const RENCANA_BATCH = [
  { dapur: 'SPPG-CB-007', sekolah: 'sdn03', porsi: 120, menu: 'Nasi, ayam teriyaki, tumis buncis, pisang',
    kurir: 'KUR-MLC-012', pic: 'PIC-RI03-021', sampai: STATUS.Disajikan, sajikan: 118, insiden: ['PKM-CKG-002'], fotoTerima: true },
  { dapur: 'SPPG-CB-007', sekolah: 'sdn03', porsi: 120, menu: 'Nasi uduk, telur balado, tumis kangkung, jeruk',
    kurir: 'KUR-MLC-012', pic: 'PIC-RI03-021', sampai: STATUS.Diterima },
  { dapur: 'SPPG-CB-007', sekolah: 'sdn03', porsi: 96, menu: 'Nasi, ikan kembung bumbu kuning, sayur sop, semangka',
    kurir: 'KUR-MLC-012', sampai: STATUS.DalamPerjalanan },
  { dapur: 'SPPG-CB-007', sekolah: 'sdn03', porsi: 120, menu: 'Nasi, semur daging, tumis wortel, pepaya',
    sampai: STATUS.SelesaiMasak },
  { dapur: 'SPPG-CB-007', sekolah: 'sdn05', porsi: 90, menu: 'Nasi, ayam goreng, capcay, pisang',
    kurir: 'KUR-MLC-015', pic: 'PIC-RI05-004', sampai: STATUS.Ditolak, insiden: ['PIC-RI05-004'],
    catatanTolak: 'Sayur basi saat tiba, porsi ditahan' },
  { dapur: 'SPPG-CB-007', sekolah: 'sdn03', porsi: 110, menu: 'Nasi, tahu bacem, sayur bayam, melon',
    sampai: STATUS.Terdaftar },
  { dapur: 'SPPG-PG-003', sekolah: 'sdn05', porsi: 100, menu: 'Nasi, pepes ikan, urap sayur, pisang',
    sampai: STATUS.Terdaftar },
];

const KETERANGAN_INSIDEN = {
  'PKM-CKG-002': 'Sampel makanan diambil untuk uji laboratorium rutin',
  'PIC-RI05-004': 'Beberapa siswa mengeluh bau tidak sedap pada sayur',
};

/**
 * Isi kontrak dengan data demo, atau lanjutkan pengisian yang terputus.
 * @param o.publik  viem public client
 * @param o.dompet  viem wallet client (transport yang sama)
 * @param o.akun    { admin, petugas: { 'SPPG-CB-007': akun, … } }. Akun = alamat (node lokal) atau LocalAccount (kunci).
 * @param o.kabar   (pesan) => void, untuk progres
 * @param o.coba    true = hanya susun daftar transaksi yang belum ada, tidak mengirim apa pun
 * @param o.unggahFoto async ({ batch, tahap, akun }) => hash. Dipanggil tepat sebelum transaksi yang membawa foto.
 * @returns {{ akunDemo, gasPerAkun: Record<string, number>, idBatch: number[], terkirim: number }}
 *          atau, kalau coba: {{ rencana: { idAkun, fungsi, ket }[] }}
 */
export async function isiDataTestnet({ publik, dompet, alamat, abi, akun, kabar = () => {}, coba = false, unggahFoto = unggahTanpaBerkas }) {
  const alamatDari = (a) => getAddress(typeof a === 'string' ? a : a.address);
  const baca = (functionName, ...args) => publik.readContract({ address: alamat, abi, functionName, args });
  const akunPetugas = (id) => {
    if (!akun.petugas[id]) throw new Error(`Kunci akun ${id} tidak ada. Jalankan: npm run testnet:akun`);
    return akun.petugas[id];
  };

  // ---------------------------------------------------------------- 1. Susun daftar transaksi yang belum ada
  const rencana = []; // { id akun, akun, fungsi, args, ket, foto? }
  const TANPA_FOTO = `0x${'0'.repeat(64)}`;
  // foto = { batch, tahap }: argumen terakhir (hash foto) diisi saat dikirim, setelah foto contoh diunggah.
  const tambah = (idAkun, a, fungsi, args, ket, foto) => rencana.push({ idAkun, akun: a, fungsi, args, ket, foto });

  const jumlahOrg = Number(await baca('jumlahOrganisasi'));
  const org = {};
  for (const [i, [kunci, jenis, nama]] of ORGANISASI.entries()) {
    const id = i + 1;
    org[kunci] = id;
    if (id <= jumlahOrg) {
      const ada = await baca('organisasi', id);
      if (ada[1] !== nama) throw new Error(`Organisasi #${id} berisi "${ada[1]}", bukan "${nama}". Kontrak ini bukan hasil seed demo.`);
    } else {
      tambah(ADMIN_DEMO.id, akun.admin, 'daftarkanOrganisasi', [jenis, nama], `organisasi ${nama}`);
    }
  }
  for (const p of PETUGAS_DEMO) {
    const a = akunPetugas(p.id);
    const profil = await baca('profilPetugas', alamatDari(a));
    if (!profil[1]) tambah(ADMIN_DEMO.id, akun.admin, 'daftarkanPetugas', [alamatDari(a), org[p.org], p.nama], `petugas ${p.nama} (${p.id})`);
  }

  const jumlahBatch = Number(await baca('jumlahBatch'));
  for (const [i, r] of RENCANA_BATCH.entries()) {
    const id = BigInt(i + 1);
    let status = -1;
    let insidenAda = 0;
    if (i + 1 <= jumlahBatch) {
      const b = await baca('lihatBatch', id);
      if (Number(b.sekolahId) !== org[r.sekolah] || b.menu !== r.menu) {
        throw new Error(`Batch #${id} tidak sesuai rencana seed (mungkin dibuat penguji). Seed dihentikan agar data tidak tercampur.`);
      }
      status = Number(b.status);
      insidenAda = Number(b.jumlahInsiden);
    }
    const kode = `B-${String(i + 1).padStart(4, '0')}`;
    if (status < STATUS.Terdaftar) tambah(r.dapur, akunPetugas(r.dapur), 'daftarkanBatch', [org[r.sekolah], r.menu, r.porsi], `${kode} didaftarkan`);
    const nomor = i + 1;
    if (r.sampai >= STATUS.SelesaiMasak && status < STATUS.SelesaiMasak) {
      tambah(r.dapur, akunPetugas(r.dapur), 'catatSelesaiMasak', [id, TANPA_FOTO], `${kode} selesai masak (berfoto)`, { batch: nomor, tahap: 'masak' });
    }
    if (r.sampai >= STATUS.DalamPerjalanan && status < STATUS.DalamPerjalanan) tambah(r.kurir, akunPetugas(r.kurir), 'ambilBatch', [id], `${kode} diambil kurir`);
    if (r.sampai >= STATUS.Diterima && status < STATUS.Diterima) {
      tambah(r.pic, akunPetugas(r.pic), 'terimaBatch', [id, r.porsi, TANPA_FOTO], `${kode} diterima sekolah${r.fotoTerima ? ' (berfoto)' : ''}`,
        r.fotoTerima ? { batch: nomor, tahap: 'terima' } : undefined);
    }
    if (r.sampai === STATUS.Disajikan && status < STATUS.Disajikan) tambah(r.pic, akunPetugas(r.pic), 'catatPenyajian', [id, r.sajikan], `${kode} disajikan`);
    if (r.sampai === STATUS.Ditolak && status < STATUS.Disajikan) {
      tambah(r.pic, akunPetugas(r.pic), 'tolakBatch', [id, KONDISI_TIDAK_LAYAK, r.porsi, r.catatanTolak, TANPA_FOTO], `${kode} ditolak sekolah (berfoto)`, { batch: nomor, tahap: 'tolak' });
    }
    for (const pelapor of (r.insiden || []).slice(insidenAda)) {
      const foto = pelapor === 'PKM-CKG-002' ? { batch: nomor, tahap: 'insiden' } : undefined; // satu laporan berfoto, satu tanpa
      tambah(pelapor, akunPetugas(pelapor), 'laporkanInsiden', [id, KETERANGAN_INSIDEN[pelapor], TANPA_FOTO], `${kode} laporan insiden${foto ? ' (berfoto)' : ''}`, foto);
    }
  }

  if (coba) return { rencana: rencana.map(({ idAkun, akun: a, fungsi, ket }) => ({ idAkun, alamat: alamatDari(a), fungsi, ket })) };

  // ---------------------------------------------------------------- 2. Kirim berurutan, tunggu tercatat satu per satu
  const gasPerAkun = {};
  kabar(rencana.length ? `${rencana.length} transaksi perlu dikirim.` : 'Data demo sudah lengkap, tidak ada transaksi baru.');
  for (const [n, t] of rencana.entries()) {
    const args = t.foto ? [...t.args.slice(0, -1), await unggahFoto({ ...t.foto, akun: alamatDari(t.akun) })] : t.args;
    const panggilan = { address: alamat, abi, functionName: t.fungsi, args, account: t.akun };
    const gas = await publik.estimateContractGas(panggilan);
    const hash = await dompet.writeContract({ ...panggilan, gas: (gas * 12n) / 10n, chain: dompet.chain ?? null });
    const receipt = await publik.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success') throw new Error(`Transaksi ${t.ket} gagal (tx ${hash}).`);
    parseEventLogs({ abi, logs: receipt.logs }); // memastikan log bisa dibaca dengan ABI ini
    gasPerAkun[t.idAkun] = (gasPerAkun[t.idAkun] || 0) + Number(receipt.gasUsed);
    kabar(`${n + 1}/${rencana.length} tercatat · blok ${receipt.blockNumber.toLocaleString('id-ID')} · ${t.ket}`, { hash, ...t });
  }

  // ---------------------------------------------------------------- 3. Akun demo untuk layar Masuk (tanpa kunci)
  const namaOrg = Object.fromEntries(ORGANISASI.map(([k, , n]) => [k, n]));
  const akunDemo = {
    catatan: 'Akun demo testnet Sepolia. Kunci privat hanya ada di server relayer, tidak pernah di file ini.',
    admin: { ...ADMIN_DEMO, akun: alamatDari(akun.admin) },
    petugas: PETUGAS_DEMO.map((p) => ({
      id: p.id, akun: alamatDari(akunPetugas(p.id)), nama: p.nama, organisasiId: org[p.org], organisasi: namaOrg[p.org],
    })),
  };
  return { akunDemo, gasPerAkun, idBatch: RENCANA_BATCH.map((_, i) => i + 1), terkirim: rencana.length };
}
