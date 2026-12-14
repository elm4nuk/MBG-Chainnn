// Bagian layar hasil pencatatan (desain Figma 07, 11, 15, 17): hero hasil, kartu "Berikutnya", bukti transaksi dari
// receipt, dan respons kontrak saat transaksi dibatalkan. Dipakai alur PIC sekolah dan TxLayar peran lain.
import { useEffect, useRef } from 'react';
import { useSesi } from '../lib/sesi.jsx';
import { angkaID, jamDetik, pendek, tanggal } from '../lib/format.js';
import { Gambar, useToast, TautanEtherscan } from './ui.jsx';
import { hasilLingkarSukses, hasilLingkarTolak, ikonBuktiPerisai, ikonResponsInfo, ikonSalin } from './aset.js';

/**
 * Layar hasil: hero hijau (tercatat) atau merah (ditolak / tidak tercatat), kartu penjelasan, lalu tombol.
 * Judul menerima fokus saat layar muncul dan diumumkan pembaca layar (status untuk sukses, alert untuk gagal).
 */
export function LayarHasil({ nada = 'ok', gagal = false, judul, pesan, children, aksi }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); window.scrollTo?.(0, 0); }, []);
  return (
    <div className={`hasil ${nada}`}>
      <section className="hasil-hero" role={gagal ? 'alert' : 'status'}>
        <span className="hasil-lingkar"><Gambar src={nada === 'ok' ? hasilLingkarSukses : hasilLingkarTolak} w={112} /></span>
        <h1 ref={ref} tabIndex={-1}>{judul}</h1>
        <p>{pesan}</p>
      </section>
      <div className="hasil-isi">{children}</div>
      {aksi && <div className="hasil-aksi">{aksi}</div>}
    </div>
  );
}

export function KartuBerikutnya({ ikon, judul, children }) {
  return (
    <section className="card berikut">
      <Gambar src={ikon} w={40} />
      <div><h2>{judul}</h2><p>{children}</p></div>
    </section>
  );
}

/**
 * Bukti transaksi dari receipt: hash, nomor blok, gas, waktu blok, akun penanda tangan, dan event kontrak.
 * Hanya dirender setelah transaksi benar-benar tercatat (bukti berasal dari receipt, bukan perkiraan).
 */
export function KartuBukti({ bukti, pencatat }) {
  const { kontrak } = useSesi();
  const [toast, tampil] = useToast();
  const salin = async () => {
    try { await navigator.clipboard.writeText(bukti.txHash); tampil('Hash transaksi disalin.'); } catch { tampil(`Salin manual: ${bukti.txHash}`); }
  };
  const event = Object.keys(bukti.event || {});
  return (
    <section className="card kartu-bukti" aria-label="Bukti transaksi">
      <h2><Gambar src={ikonBuktiPerisai} w={16} h={20} />Bukti transaksi</h2>
      <dl>
        <div>
          <dt>Hash</dt>
          <dd>
            <TautanEtherscan nilai={bukti.txHash}><span className="mono" title={bukti.txHash}>{pendek(bukti.txHash, 6, 5)}</span></TautanEtherscan>
            <button type="button" className="salin" aria-label="Salin hash transaksi" onClick={salin}><Gambar src={ikonSalin} w={14} /></button>
          </dd>
        </div>
        <div><dt>Nomor blok</dt><dd><span className="mono">#{angkaID(bukti.blok)}</span></dd></div>
        {bukti.gas > 0 && <div><dt>Gas terpakai</dt><dd><span className="mono">{angkaID(bukti.gas)}</span></dd></div>}
        <div><dt>Waktu blok</dt><dd>{tanggal(bukti.waktu)} · {jamDetik(bukti.waktu)}</dd></div>
        {bukti.dari && <div><dt>Akun pencatat</dt><dd>{pencatat ? `${pencatat} · ` : ''}<span className="mono" title={bukti.dari}>{pendek(bukti.dari, 6, 4)}</span></dd></div>}
        {event.length > 0 && <div><dt>Event</dt><dd><span className="mono">{event.join(', ')}</span></dd></div>}
        {kontrak && <div><dt>Jaringan</dt><dd>MBG-Chain {kontrak.jaringan} · chainId {kontrak.chainId}</dd></div>}
      </dl>
      {toast}
    </section>
  );
}

/** Respons kontrak saat transaksi dibatalkan (revert): fungsi, hasil, kode galat, dan waktu blok saat ditolak. */
export function KartuRespons({ fungsi, kode, waktu }) {
  return (
    <section className="card kartu-bukti" aria-label="Respons kontrak">
      <h2><Gambar src={ikonResponsInfo} w={16} />Respons kontrak</h2>
      <dl>
        {fungsi && <div><dt>Fungsi</dt><dd><span className="mono">{fungsi}</span></dd></div>}
        <div><dt>Hasil</dt><dd><span className="mono bahaya">Dibatalkan (revert)</span></dd></div>
        {kode && <div><dt>Alasan kontrak</dt><dd><span className="mono">{kode}</span></dd></div>}
        {waktu > 0 && <div><dt>Waktu blok</dt><dd>{jamDetik(waktu)}</dd></div>}
      </dl>
    </section>
  );
}
