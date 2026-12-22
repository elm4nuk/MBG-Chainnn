// Penghubung aplikasi (React) ke smart contract MBGChain melalui viem.
// Dipakai juga oleh script demo dan unit test, jadi koneksi front-end teruji dengan kode yang sama.
// API kelas ini sama dengan versi Web3.js sebelumnya, sehingga layar aplikasi tidak perlu berubah.
import {
  BaseError, ContractFunctionRevertedError, HttpRequestError, TimeoutError, TransactionNotFoundError,
  createPublicClient, createWalletClient, custom, encodeFunctionData, getAddress, http, parseEventLogs,
} from 'viem';

export const JENIS_ORGANISASI = ['Belum terdaftar', 'SPPG', 'Mitra distribusi', 'Sekolah', 'Puskesmas'];
export const STATUS_BATCH = ['Terdaftar', 'Selesai masak', 'Dalam perjalanan', 'Diterima', 'Disajikan', 'Ditolak'];
export const KELAYAKAN = ['Belum dimasak', 'Aman', 'Mendekati batas', 'Kedaluwarsa'];
export const ALASAN_TOLAK = ['-', 'Lewat batas 4 jam', 'Kondisi tidak layak', 'Alasan lain'];

/** Aturan waktu bawaan = aturan BGN (4 jam, peringatan 60 menit sebelum batas). Dipakai lokal, test, dan demo Pages. */
export const WAKTU_BAWAAN = Object.freeze({ batasKonsumsi: 4 * 3600, ambangPeringatan: 3600 });
/** Argumen constructor MBGChain(batas, ambang), dalam detik. Testnet demo boleh memakai batas pendek. */
export const argumenDeploy = ({ batasKonsumsi, ambangPeringatan } = WAKTU_BAWAAN) => [BigInt(batasKonsumsi), BigInt(ambangPeringatan)];
/** Durasi untuk teks layar: 14400 → "4 jam", 1200 → "20 menit", 5400 → "1 jam 30 menit". */
export function teksDurasi(detik) {
  const j = Math.floor(detik / 3600);
  const m = Math.round((detik % 3600) / 60);
  return [j && `${j} jam`, m && `${m} menit`].filter(Boolean).join(' ') || `${detik} detik`;
}
// Teks batas yang dipakai pesan di bawah; diperbarui oleh klien.aturanWaktu() dari kontrak yang terhubung.
let teksBatas = teksDurasi(WAKTU_BAWAAN.batasKonsumsi);
Object.defineProperty(ALASAN_TOLAK, 1, { get: () => `Lewat batas ${teksBatas}`, enumerable: true });

/** Pesan untuk setiap custom error di kontrak (ditampilkan apa adanya di UI). */
export const PESAN_ERROR = {
  BukanAdmin: 'Hanya admin BGN yang dapat melakukan tindakan ini.',
  BukanPetugas: 'Akun Anda tidak berwenang untuk tindakan ini.',
  BatchOrganisasiLain: 'Batch ini bukan untuk sekolah atau dapur Anda.',
  OrganisasiTidakValid: 'Organisasi tujuan tidak valid.',
  BatchTidakDitemukan: 'Batch tidak ditemukan. Periksa kembali kode QR.',
  StatusTidakSesuai: 'Status batch sudah berubah. Muat ulang data batch.',
  PorsiTidakValid: 'Jumlah porsi tidak valid.',
  AlasanTidakValid: 'Pilih alasan penolakan.',
  get BatasWaktuTerlewati() { return `Batas ${teksBatas} sudah lewat, penyajian ditolak sistem. Catat penolakan batch.`; },
  get BelumKedaluwarsa() { return `Batch belum melewati batas ${teksBatas}. Pilih alasan penolakan lain.`; },
  ParameterWaktuTidakValid: 'Aturan waktu tidak valid: batas konsumsi dan ambang peringatan harus lebih dari 0, dan ambang harus lebih kecil dari batas.',
  BelumMasuk: 'Masuk terlebih dahulu.',
  KirimanTidakPasti: 'Pencatatan sebelumnya belum bisa dipastikan masuk atau tidak. Muat ulang data sebelum mencatat lagi.',
  BuktiFotoWajib: 'Lampirkan foto bukti dulu. Tahap ini wajib berfoto.',
};

/** bytes32 kosong = tanpa foto. Foto disimpan di database; on-chain hanya SHA-256-nya (lihat server/bukti.js). */
export const HASH_KOSONG = `0x${'0'.repeat(64)}`;
const hashFotoArg = (h) => (h && /^0x[0-9a-fA-F]{64}$/.test(h) ? h.toLowerCase() : HASH_KOSONG);
/** Event yang membawa hash foto → nama tahap foto (sama dengan kolom `tahap` di database bukti). */
export const TAHAP_FOTO = { BatchSelesaiMasak: 'masak', BatchDiterima: 'terima', BatchDitolak: 'tolak', InsidenDilaporkan: 'insiden' };

export const kodeBatch = (id) => `B-${String(id).padStart(4, '0')}`;
export const idBatch = (kodeAtauId) => Number(String(kodeAtauId).replace(/[^0-9]/g, ''));

const angka = (x) => Number(x ?? 0); // viem mengembalikan BigInt untuk uint
const ALAMAT_KOSONG = /^0x0{40}$/i;
/** Jumlah blok yang ditelusuri saat memastikan nasib kiriman sebelumnya (chain lokal: ±1 blok per 5 detik). */
const BATAS_TELUSUR = 720;
const sama = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
/**
 * Node MENJAWAB bahwa nonce kiriman tidak sesuai (mis. akun yang sama baru dipakai di perangkat lain).
 * Gagal jaringan bukan galat nonce: pesan HTTP viem memuat isi permintaan, termasuk kata "nonce".
 */
function galatNonce(e) {
  if (!(e instanceof BaseError)) return /nonce/i.test(String(e?.message || ''));
  if (e.walk((x) => x instanceof HttpRequestError || x instanceof TimeoutError)) return false;
  return /nonce|already known|already imported|underpriced/i.test(`${e.shortMessage || ''} ${e.details || ''}`);
}

/** Kesalahan yang siap ditampilkan. jenis: 'ditolak' (aturan kontrak) | 'jaringan' (node tidak terjangkau). */
export class KesalahanMBG extends Error {
  constructor(jenis, kode, pesan, detail) {
    super(pesan);
    this.name = 'KesalahanMBG';
    this.jenis = jenis;
    this.kode = kode;
    this.detail = detail;
  }
}

/** Ubah argumen custom error (array) menjadi objek bernama, mis. { batasKonsumsi: 1712345678 }. */
function argumenBernama(abi, namaError, args = []) {
  const masukan = abi?.find((x) => x.type === 'error' && x.name === namaError)?.inputs || [];
  return Object.fromEntries(masukan.map((m, i) => [m.name || String(i), typeof args[i] === 'bigint' ? Number(args[i]) : args[i]]));
}

/**
 * Error dari relayer demo testnet (server/relayer.js) berbentuk "[Kode] pesan Bahasa Indonesia".
 * Kode jaringan (bisa dicoba lagi) dibedakan dari penolakan aturan demo.
 */
const GALAT_RELAYER = /\[(SaldoDemoHabis|TerlaluBanyakPermintaan|KodeDemoSalah|DitolakRelayer|BukanAkunDemo|AkunBacaSaja|MetodeDilarang|JaringanHulu|RelayerBelumSiap|JaringanSalah)\]\s*([^"\n\\]*?\.)(?=\s|"|$)/;
const RELAYER_JARINGAN = new Set(['TerlaluBanyakPermintaan', 'JaringanHulu', 'RelayerBelumSiap']);

export function terjemahkanError(e, abi) {
  if (e instanceof KesalahanMBG) return e;
  const bagian = e instanceof BaseError ? [e.details, e.shortMessage, e.message] : [e?.message, String(e)];
  const relayer = bagian.map((t) => GALAT_RELAYER.exec(String(t || ''))).find(Boolean);
  if (relayer) return new KesalahanMBG(RELAYER_JARINGAN.has(relayer[1]) ? 'jaringan' : 'ditolak', relayer[1], relayer[2].trim());
  if (e instanceof BaseError) {
    const tolak = e.walk((x) => x instanceof ContractFunctionRevertedError);
    const nama = tolak?.data?.errorName;
    if (nama && PESAN_ERROR[nama]) return new KesalahanMBG('ditolak', nama, PESAN_ERROR[nama], argumenBernama(abi, nama, tolak.data.args));
    if (e.walk((x) => x instanceof HttpRequestError || x instanceof TimeoutError)) {
      return new KesalahanMBG('jaringan', 'Jaringan', 'Tidak dapat terhubung ke jaringan MBG-Chain. Periksa koneksi lalu coba lagi.', e.shortMessage);
    }
  }
  const teks = String(e?.message || e);
  // Node: "fetch failed"; Chrome: "Failed to fetch"; Firefox: "NetworkError…"; Safari: "Load failed"
  if (/fetch failed|failed to fetch|load failed|networkerror|HTTP request failed|ECONNREFUSED|ENOTFOUND|network|connection|timeout|socket/i.test(teks + String(e?.cause?.message || ''))) {
    return new KesalahanMBG('jaringan', 'Jaringan', 'Tidak dapat terhubung ke jaringan MBG-Chain. Periksa koneksi lalu coba lagi.', teks);
  }
  if (/prun|history unavailable|missing trie node/i.test(teks)) {
    return new KesalahanMBG('jaringan', 'DataLama', 'Server blockchain sedang tidak bisa membaca data lama. Coba lagi sebentar.', teks);
  }
  return new KesalahanMBG('ditolak', 'TidakDiketahui', 'Transaksi dibatalkan oleh smart contract.', teks);
}

export class MBGChainClient {
  /**
   * @param transport transport viem (http untuk URL RPC, custom untuk provider EIP-1193)
   * @param deployment isi deployments/<jaringan>.json ({ address, abi, blockNumber?, chainId?, ... })
   *   blockNumber = blok deploy: event dibaca mulai dari sini, bukan dari blok 0.
   *   potonganLog = rentang blok maksimum per eth_getLogs (bawaan 5.000; dibagi dua otomatis kalau RPC menolak).
   */
  constructor(transport, deployment) {
    // Jaringan lokal (Hardhat/Ganache) cepat, jadi receipt dicek tiap 250 ms. Testnet (±12 detik per blok, RPC
    // berbayar/terbatas) cukup tiap 2,5 detik.
    const lokal = !deployment.chainId || [1337, 31337].includes(Number(deployment.chainId));
    this.publik = createPublicClient({ transport, pollingInterval: deployment.pollingInterval ?? (lokal ? 250 : 2_500) });
    this._blokAwal = BigInt(deployment.blockNumber || 0);
    this._potongan = BigInt(deployment.potonganLog || 5_000);
    this._log = { sampai: this._blokAwal - 1n, daftar: [], ekor: [], proses: null }; // cache event kontrak (per sesi)
    // RPC publik = banyak node di balik load balancer; node yang menjawab bisa tertinggal 1–2 blok. Maka:
    // (a) blok terakhir yang BELUM aman tidak disimpan di cache event (selalu dibaca ulang), dan
    // (b) setelah transaksi sendiri tercatat di blok N, pembacaan sementara memakai blok ≥ N (lihat _baca).
    this._blokAman = lokal ? 0n : 5n;
    this._blokMinimum = 0n;
    this.dompet = createWalletClient({ transport });
    this.alamat = getAddress(deployment.address);
    this.abi = deployment.abi;
    this.akun = null;
    this._nama = new Map();
  }

  /** provider: URL RPC (mis. http://127.0.0.1:8545) atau provider EIP-1193 (Hardhat, Ganache di browser). */
  static hubungkan(provider, deployment) {
    const transport = typeof provider === 'string'
      ? http(provider, { retryCount: 0, timeout: 15_000 })
      : custom(provider, { retryCount: 0 }); // penolakan kontrak tidak perlu diulang
    return new MBGChainClient(transport, deployment);
  }

  // ------------------------------------------------------------ Akun

  admin() {
    return this._baca('admin');
  }

  /** Aturan waktu kontrak ini (detik): { batasKonsumsi, ambangPeringatan }. Dibaca sekali lalu disimpan. */
  async aturanWaktu() {
    if (!this._waktu) {
      const [batas, ambang] = await Promise.all([this._baca('BATAS_KONSUMSI'), this._baca('AMBANG_PERINGATAN')]);
      this._waktu = { batasKonsumsi: angka(batas), ambangPeringatan: angka(ambang) };
      teksBatas = teksDurasi(this._waktu.batasKonsumsi);
    }
    return this._waktu;
  }

  async profil(akun) {
    const r = await this._baca('profilPetugas', akun);
    const jenis = angka(r.jenis);
    return { akun, nama: r.nama, aktif: r.aktif, organisasiId: angka(r.organisasiId), jenis, peran: JENIS_ORGANISASI[jenis], organisasi: r.namaOrganisasi };
  }

  /** Menautkan akun yang login. Peran dibaca dari kontrak (admin BGN atau jenis organisasi petugas), bukan dari aplikasi. */
  async masuk(akun) {
    const [p, admin] = await Promise.all([this.profil(akun), this.admin()]);
    if (admin.toLowerCase() === akun.toLowerCase()) {
      this.akun = getAddress(akun);
      return { ...p, nama: 'Admin BGN', peran: 'Admin BGN', admin: true };
    }
    if (!p.aktif) throw new KesalahanMBG('ditolak', 'BukanPetugas', PESAN_ERROR.BukanPetugas);
    this.akun = getAddress(akun);
    return { ...p, admin: false };
  }

  // ------------------------------------------------------------ Baca data (gratis, tanpa transaksi)

  /** Jam blockchain saat ini (blok 'pending'); dipakai untuk hitung mundur batas 4 jam di layar. */
  async waktuChain() {
    try {
      return angka((await this.publik.getBlock({ blockTag: 'pending' })).timestamp);
    } catch {
      return angka((await this._jalankan(() => this.publik.getBlock({ blockTag: 'latest' }))).timestamp);
    }
  }

  async batch(kodeAtauId) {
    const id = idBatch(kodeAtauId);
    const [b, k] = await Promise.all([this._baca('lihatBatch', BigInt(id)), this._baca('cekKelayakan', BigInt(id))]);
    const [dapur, sekolah, petugasDapur, kurir, penerima, pencatat] = await Promise.all([
      this._namaOrganisasi(b.dapurId), this._namaOrganisasi(b.sekolahId),
      this._namaPetugas(b.petugasDapur), this._namaPetugas(b.kurir), this._namaPetugas(b.penerima), this._namaPetugas(b.pencatat),
    ]);
    const status = angka(b.status);
    const kelayakan = angka(k.status);
    const riwayat = [
      { tahap: 'Didaftarkan', waktu: angka(b.waktuDaftar), oleh: dapur },
      { tahap: 'Selesai masak', waktu: angka(b.waktuMasak), oleh: petugasDapur },
      { tahap: 'Diambil kurir', waktu: angka(b.waktuDiambil), oleh: kurir },
      { tahap: 'Diterima sekolah', waktu: angka(b.waktuDiterima), oleh: penerima, porsi: angka(b.porsiDiterima) },
      { tahap: status === 5 ? 'Ditolak' : 'Disajikan', waktu: angka(b.waktuSelesai), oleh: pencatat, porsi: angka(b.porsiSelesai) },
    ].filter((r) => r.waktu > 0);
    return {
      id, kode: kodeBatch(id), menu: b.menu, porsi: angka(b.porsi),
      dapurId: angka(b.dapurId), dapur, sekolahId: angka(b.sekolahId), sekolah,
      status, statusTeks: STATUS_BATCH[status], selesai: status >= 4, // sudah disajikan / ditolak
      kelayakan, kelayakanTeks: KELAYAKAN[kelayakan],
      waktuMasak: angka(b.waktuMasak), batasKonsumsi: angka(k.batasKonsumsi), sisaDetik: angka(k.sisaDetik),
      porsiDiterima: angka(b.porsiDiterima), porsiSelesai: angka(b.porsiSelesai),
      alasanTolak: ALASAN_TOLAK[angka(b.alasanTolak)], jumlahInsiden: angka(b.jumlahInsiden),
      akun: { petugasDapur: b.petugasDapur, kurir: b.kurir, penerima: b.penerima, pencatat: b.pencatat },
      riwayat,
    };
  }

  /** Semua batch di jaringan (dipakai pengawas dan kurir). */
  async semuaBatch() {
    const n = angka(await this._baca('jumlahBatch'));
    return Promise.all(Array.from({ length: n }, (_, i) => this.batch(i + 1)));
  }

  async daftarOrganisasi() {
    const n = angka(await this._baca('jumlahOrganisasi'));
    return Promise.all(Array.from({ length: n }, async (_, i) => {
      const o = await this._baca('organisasi', i + 1);
      const jenis = angka(o.jenis);
      return { id: i + 1, jenis, jenisTeks: JENIS_ORGANISASI[jenis], nama: o.nama };
    }));
  }

  /** Petugas dari event PetugasDidaftarkan, dengan status terkini dari kontrak. */
  async daftarPetugas() {
    const ev = await this._event('PetugasDidaftarkan');
    const akunUnik = [...new Set(ev.map((e) => e.args.akun))];
    return Promise.all(akunUnik.map((akun) => this.profil(akun)));
  }

  /** Akun yang dikelola node (prototype: akun chain lokal), dipakai admin saat mendaftarkan petugas. */
  async akunNode() {
    return (await this._jalankan(() => this.dompet.getAddresses())).map((a) => getAddress(a));
  }

  async jaringan() {
    return { chainId: angka(await this._jalankan(() => this.publik.getChainId())), kontrak: this.alamat };
  }

  /** Alat demo khusus jaringan lokal (Hardhat/Ganache): memajukan jam blockchain untuk memperlihatkan aturan 4 jam. */
  async majukanWaktuLokal(menit) {
    const { chainId } = await this.jaringan();
    if (chainId !== 1337 && chainId !== 31337) throw new KesalahanMBG('ditolak', 'BukanLokal', 'Simulasi waktu hanya untuk jaringan lokal.');
    await this._jalankan(() => this.publik.request({ method: 'evm_increaseTime', params: [Math.round(menit * 60)] }));
    await this._jalankan(() => this.publik.request({ method: 'evm_mine', params: [] }));
    return this.waktuChain();
  }

  /** Daftar batch per sekolah/dapur dari event BatchDidaftarkan (kontrak tidak perlu menyimpan array). */
  async daftarBatch({ sekolahId, dapurId } = {}) {
    const args = {};
    if (sekolahId) args.sekolahId = sekolahId;
    if (dapurId) args.dapurId = dapurId;
    const ev = await this._event('BatchDidaftarkan', args);
    return Promise.all(ev.map((e) => this.batch(angka(e.args.id))));
  }

  /** Jejak audit satu batch: semua event yang menyebut batch tersebut, urut waktu, beserta penanda tangan transaksinya (UC-10). */
  async jejakAudit(kodeAtauId) {
    const id = idBatch(kodeAtauId);
    const semua = await this._event();
    const milikBatch = semua.filter((e) => e.eventName?.startsWith('Batch') || e.eventName === 'InsidenDilaporkan')
      .filter((e) => angka(e.args.id) === id);
    return Promise.all(milikBatch.map(async (e) => {
      const [blok, tx] = await Promise.all([
        this._jalankan(() => this.publik.getBlock({ blockNumber: e.blockNumber })),
        this._jalankan(() => this.publik.getTransaction({ hash: e.transactionHash })),
      ]);
      return {
        event: e.eventName,
        blok: angka(e.blockNumber),
        txHash: e.transactionHash,
        waktu: angka(blok.timestamp),
        dari: tx?.from ? getAddress(tx.from) : '',
        data: normalisasi(e.args),
      };
    }));
  }

  /**
   * Hash foto bukti yang tercatat di blockchain untuk satu batch (dari event), urut waktu:
   * [{ tahap: 'masak'|'terima'|'tolak'|'insiden', hashFoto, txHash, blok }]. Foto tanpa lampiran (hash kosong) dilewati.
   */
  async hashFotoBatch(kodeAtauId) {
    const id = idBatch(kodeAtauId);
    const semua = await this._event();
    return semua.filter((e) => TAHAP_FOTO[e.eventName] && angka(e.args.id) === id && e.args.hashFoto && e.args.hashFoto !== HASH_KOSONG)
      .map((e) => ({ tahap: TAHAP_FOTO[e.eventName], hashFoto: e.args.hashFoto.toLowerCase(), txHash: e.transactionHash, blok: angka(e.blockNumber) }));
  }

  // ------------------------------------------------------------ Transaksi (butuh akun yang sudah masuk)

  /** jenis: 1 = SPPG, 2 = mitra distribusi, 3 = sekolah, 4 = Puskesmas (khusus admin BGN) */
  daftarkanOrganisasi(jenis, nama, opsi) { return this._kirim('daftarkanOrganisasi', [jenis, nama], opsi); }
  daftarkanPetugas(akun, organisasiId, nama, opsi) { return this._kirim('daftarkanPetugas', [getAddress(akun), organisasiId, nama], opsi); }
  nonaktifkanPetugas(akun, opsi) { return this._kirim('nonaktifkanPetugas', [getAddress(akun)], opsi); }

  daftarkanBatch(sekolahId, menu, porsi, opsi) { return this._kirim('daftarkanBatch', [sekolahId, menu, porsi], opsi); }
  /** hashFoto: SHA-256 foto bukti (0x + 64 hex) yang sudah diunggah ke database. Wajib untuk selesai masak & tolak. */
  catatSelesaiMasak(id, hashFoto, opsi) { return this._kirim('catatSelesaiMasak', [BigInt(idBatch(id)), hashFotoArg(hashFoto)], opsi); }
  ambilBatch(id, opsi) { return this._kirim('ambilBatch', [BigInt(idBatch(id))], opsi); }
  terimaBatch(id, porsi, hashFoto, opsi) { return this._kirim('terimaBatch', [BigInt(idBatch(id)), porsi, hashFotoArg(hashFoto)], opsi); }
  catatPenyajian(id, porsi, opsi) { return this._kirim('catatPenyajian', [BigInt(idBatch(id)), porsi], opsi); }
  /** alasan: 1 = lewat batas 4 jam, 2 = kondisi tidak layak, 3 = lainnya */
  tolakBatch(id, alasan, porsi, catatan = '', hashFoto, opsi) { return this._kirim('tolakBatch', [BigInt(idBatch(id)), alasan, porsi, catatan, hashFotoArg(hashFoto)], opsi); }
  laporkanInsiden(id, keterangan, hashFoto, opsi) { return this._kirim('laporkanInsiden', [BigInt(idBatch(id)), keterangan, hashFotoArg(hashFoto)], opsi); }

  /**
   * Alur satu transaksi, sama dengan state UI di Session 10:
   * memeriksa -> menunggu (Pending) -> tercatat (Confirmed), atau gagal (Rejected / Failed).
   * Tidak ada pop-up dompet: akun petugas dikelola jaringan berizin (di prototype: akun node lokal).
   *
   * "Coba lagi" yang aman untuk SEMUA fungsi, termasuk yang tidak dijaga status di kontrak (daftarkanBatch,
   * daftarkanOrganisasi, laporkanInsiden): tepat sebelum mengirim, klien mencatat jejak kiriman { nonce, blokAwal }
   * dan melaporkannya lewat onStatus('disiapkan', jejak). Transaksi dikirim dengan nonce itu. Bila koneksi putus,
   * pemanggil mengulang dengan opsi.lanjutan = jejak (ditambah txHash bila sudah diketahui). Klien lalu memeriksa
   * dulu apakah kiriman lama sudah masuk blok: kalau sudah, buktinya dikembalikan dengan dipulihkan: true dan tidak
   * ada transaksi kedua; kalau belum, transaksi dikirim ulang dengan nonce yang sama, sehingga jaringan hanya bisa
   * menerima salah satunya.
   */
  async _kirim(fungsi, args, { onStatus, lanjutan } = {}) {
    const lapor = (tahap, data) => onStatus && onStatus(tahap, data);
    if (!this.akun) throw new KesalahanMBG('ditolak', 'BelumMasuk', PESAN_ERROR.BelumMasuk);
    const panggilan = { address: this.alamat, abi: this.abi, functionName: fungsi, args, account: this.akun };
    let jejak = Number.isInteger(lanjutan?.nonce) ? { ...lanjutan } : null;
    try {
      lapor('memeriksa');
      for (let upaya = 0; ; upaya += 1) {
        if (jejak) {
          const lama = await this._periksaKiriman(jejak, panggilan);
          if (lama.bukti) { lapor('tercatat', lama.bukti); return lama.bukti; }
          if (lama.baru) jejak = null; // nonce itu dipakai transaksi lain: kiriman lama pasti tidak masuk
        }
        await this.publik.simulateContract(panggilan);         // simulasi (eth_call): aturan kontrak dicek tanpa biaya
        const gas = await this.publik.estimateContractGas(panggilan);
        if (!jejak) {
          const [nonce, blok] = await Promise.all([
            this.publik.getTransactionCount({ address: this.akun, blockTag: 'pending' }),
            this.publik.getBlockNumber({ cacheTime: 0 }),
          ]);
          jejak = { nonce, blokAwal: angka(blok) };
          lapor('disiapkan', { ...jejak });
        }
        let txHash;
        try {
          txHash = await this.dompet.writeContract({ ...panggilan, nonce: jejak.nonce, gas: (gas * 12n) / 10n, chain: null });
        } catch (e) {
          // Nonce sudah terpakai sebelum kiriman ini sampai: pastikan dulu milik siapa, baru putuskan kirim ulang.
          // Di testnet transaksi pemakai nonce itu bisa masih antre: tunggu sampai masuk blok supaya bisa ditelusuri.
          if (upaya === 0 && galatNonce(e)) { await this._tungguNonceTerpakai(jejak.nonce, e); continue; }
          throw e;
        }
        jejak.txHash = txHash;
        lapor('menunggu', { txHash });
        const bukti = await this._tungguBukti(txHash, fungsi);
        lapor('tercatat', bukti);
        return bukti;
      }
    } catch (e) {
      let err = terjemahkanError(e, this.abi);
      if (err.kode === 'TidakDiketahui') {
        // Gagal saat dieksekusi (mis. batas lewat tepat sebelum blok dibuat): simulasikan ulang untuk tahu alasannya.
        try { await this.publik.simulateContract(panggilan); } catch (e2) { err = terjemahkanError(e2, this.abi); }
      }
      lapor('gagal', err);
      throw err;
    }
  }

  /**
   * Kalau nonce ini sedang dipegang transaksi lain yang masih antre (pending), tunggu (maks. 90 detik) sampai
   * transaksi itu masuk blok supaya bisa ditelusuri. Kalau tidak ada yang memegangnya, langsung kembali.
   */
  async _tungguNonceTerpakai(nonce, galat) {
    // Jawaban node ini PASTI berarti nonce tsb sudah dipakai transaksi lain (antre atau sudah masuk blok), walau
    // node yang kita tanya berikutnya (RPC publik, load balancer) belum melihatnya.
    const pasti = /underpriced|already known|already imported|nonce too low/i.test(`${galat?.shortMessage || ''} ${galat?.details || ''} ${galat?.message || ''}`);
    if (!pasti) {
      const antre = await this.publik.getTransactionCount({ address: this.akun, blockTag: 'pending' }).catch(() => 0);
      if (antre <= nonce) return;
    }
    const batas = Date.now() + 90_000;
    while (Date.now() < batas) {
      if (await this.publik.getTransactionCount({ address: this.akun, blockTag: 'latest' }) > nonce) return;
      await new Promise((r) => setTimeout(r, this.publik.pollingInterval));
    }
  }

  /** Tunggu receipt lalu susun bukti transaksi. Receipt yang gagal dieksekusi dilempar sebagai error. */
  async _tungguBukti(txHash, fungsi, dipulihkan = false) {
    const receipt = await this.publik.waitForTransactionReceipt({ hash: txHash });
    if (receipt.blockNumber > this._blokMinimum) this._blokMinimum = receipt.blockNumber;
    if (receipt.status !== 'success') throw Object.assign(new Error('Transaksi gagal dieksekusi'), { receipt });
    const blok = await this.publik.getBlock({ blockNumber: receipt.blockNumber });
    const event = Object.fromEntries(parseEventLogs({ abi: this.abi, logs: receipt.logs })
      .filter((l) => sama(l.address, this.alamat))
      .map((l) => [l.eventName, normalisasi(l.args)]));
    const bukti = { txHash, blok: angka(receipt.blockNumber), waktu: angka(blok.timestamp), gas: angka(receipt.gasUsed), dari: this.akun, fungsi, event };
    return dipulihkan ? { ...bukti, dipulihkan: true } : bukti;
  }

  /**
   * Nasib kiriman sebelumnya (lihat _kirim). Hasil:
   * { bukti } sudah tercatat, jangan kirim lagi · { baru: true } nonce dipakai transaksi lain, kiriman lama tidak
   * akan pernah masuk · {} belum masuk blok, aman dikirim ulang dengan nonce yang sama.
   */
  async _periksaKiriman(jejak, panggilan) {
    const fungsi = panggilan.functionName;
    if (jejak.txHash) {
      // Hash sudah diketahui: transaksi ada di node (sudah masuk blok atau masih antre), cukup tunggu receipt-nya.
      const tx = await this.publik.getTransaction({ hash: jejak.txHash }).catch((e) => {
        if (e instanceof TransactionNotFoundError) return null;
        throw e;
      });
      if (tx) return { bukti: await this._tungguBukti(jejak.txHash, fungsi, true) };
    }
    const terpakai = await this.publik.getTransactionCount({ address: this.akun, blockTag: 'latest' });
    if (terpakai <= jejak.nonce) return {};
    // Nonce sudah terpakai. Cari transaksinya di blok sejak jejak dibuat, lalu cocokkan dengan panggilan ini.
    const data = encodeFunctionData({ abi: this.abi, functionName: fungsi, args: panggilan.args });
    const akhir = Math.min(angka(await this.publik.getBlockNumber({ cacheTime: 0 })), jejak.blokAwal + BATAS_TELUSUR);
    for (let dari = jejak.blokAwal; dari <= akhir; dari += 24) {
      const nomor = Array.from({ length: Math.min(24, akhir - dari + 1) }, (_, i) => BigInt(dari + i));
      const blok = await Promise.all(nomor.map((blockNumber) => this.publik.getBlock({ blockNumber, includeTransactions: true })));
      const tx = blok.flatMap((b) => b.transactions).find((t) => sama(t.from, this.akun) && t.nonce === jejak.nonce);
      if (!tx) continue;
      if (!sama(tx.to, this.alamat) || !sama(tx.input, data)) return { baru: true };
      return { bukti: await this._tungguBukti(tx.hash, fungsi, true) };
    }
    throw new KesalahanMBG('ditolak', 'KirimanTidakPasti', PESAN_ERROR.KirimanTidakPasti);
  }

  // ------------------------------------------------------------ Internal

  /** Baca fungsi view; keluaran ganda (mis. profilPetugas) dijadikan objek bernama seperti struct. */
  async _baca(fungsi, ...args) {
    const hasil = await this._jalankan(() => this._bacaSegar({ address: this.alamat, abi: this.abi, functionName: fungsi, args }));
    const keluaran = this.abi.find((x) => x.type === 'function' && x.name === fungsi)?.outputs || [];
    if (keluaran.length > 1 && Array.isArray(hasil)) return Object.fromEntries(keluaran.map((o, i) => [o.name || String(i), hasil[i]]));
    return hasil;
  }

  /**
   * Event kontrak (semua, atau satu nama dengan filter args), dari blok deploy sampai blok terbaru.
   * Event disimpan di cache per sesi: pemanggilan berikutnya hanya mengambil blok yang belum dibaca. Rentang diambil
   * per potongan; kalau RPC menolak (banyak RPC publik membatasi rentang eth_getLogs), potongan dibagi dua.
   */
  async _event(eventName, args) {
    await this._jalankan(() => this._segarkanLog());
    const cocok = (nilai, harus) => (typeof nilai === 'string' ? sama(nilai, harus) : String(nilai) === String(harus));
    return [...this._log.daftar, ...this._log.ekor].filter((e) => (!eventName || e.eventName === eventName)
      && Object.entries(args || {}).every(([k, v]) => cocok(e.args?.[k], v)));
  }

  _segarkanLog() {
    // Dua halaman yang meminta bersamaan memakai satu pengambilan yang sama.
    this._log.proses ||= (async () => {
      try {
        let terbaru = await this.publik.getBlockNumber({ cacheTime: 0 });
        if (terbaru < this._blokMinimum) terbaru = this._blokMinimum; // node tertinggal: minimal blok transaksi kita
        const batasCache = terbaru - this._blokAman; // blok sampai sini dianggap aman disimpan
        const ekor = [];
        let dari = this._log.sampai + 1n;
        let potongan = this._potongan;
        while (dari <= terbaru) {
          const sampai = dari + potongan - 1n < terbaru ? dari + potongan - 1n : terbaru;
          let logs;
          try {
            logs = await this.publik.getLogs({ address: this.alamat, fromBlock: dari, toBlock: sampai });
          } catch (e) {
            if (potongan > 1n && !(e instanceof HttpRequestError || e instanceof TimeoutError)) { potongan /= 2n; continue; }
            throw e;
          }
          for (const ev of parseEventLogs({ abi: this.abi, logs })) (ev.blockNumber <= batasCache ? this._log.daftar : ekor).push(ev);
          if (sampai <= batasCache) this._log.sampai = sampai;
          else if (this._log.sampai < batasCache) this._log.sampai = batasCache;
          dari = sampai + 1n;
        }
        if (this._log.sampai + 1n <= terbaru || ekor.length) this._log.ekor = ekor; // node tertinggal: ekor lama dipertahankan
      } finally {
        this._log.proses = null;
      }
    })();
    return this._log.proses;
  }

  /**
   * readContract yang tidak pernah lebih tua dari transaksi kita sendiri. Kalau blok 'latest' di node yang menjawab
   * masih di bawah blok transaksi terakhir, baca di blok transaksi itu; node yang belum punya blok tsb dicoba lagi.
   */
  async _bacaSegar(p) {
    if (!this._blokMinimum) return this.publik.readContract(p);
    for (let coba = 0; ; coba += 1) {
      try {
        const terbaru = await this.publik.getBlockNumber({ cacheTime: 0 });
        return await this.publik.readContract({ ...p, blockNumber: terbaru > this._blokMinimum ? terbaru : this._blokMinimum });
      } catch (e) {
        const belumAda = /header not found|unknown block|block not found|not available|missing trie|after last accepted/i.test(`${e?.details || ''} ${e?.message || ''}`);
        if (!belumAda || coba >= 4) {
          if (belumAda) return this.publik.readContract(p); // menyerah: baca 'latest' biasa
          throw e;
        }
        await new Promise((r) => setTimeout(r, 1_200));
      }
    }
  }

  async _jalankan(fn) {
    try { return await fn(); } catch (e) { throw terjemahkanError(e, this.abi); }
  }

  async _namaOrganisasi(id) {
    const n = angka(id);
    if (!n) return '';
    if (!this._nama.has(`o${n}`)) this._nama.set(`o${n}`, (await this._baca('organisasi', n)).nama);
    return this._nama.get(`o${n}`);
  }

  async _namaPetugas(akun) {
    if (!akun || ALAMAT_KOSONG.test(akun)) return '';
    if (!this._nama.has(akun)) this._nama.set(akun, (await this._baca('petugas', akun)).nama);
    return this._nama.get(akun);
  }
}

function normalisasi(nilai) {
  const hasil = {};
  for (const [k, v] of Object.entries(nilai || {})) {
    if (/^\d+$/.test(k)) continue;
    hasil[k] = typeof v === 'bigint' ? Number(v) : v;
  }
  return hasil;
}
