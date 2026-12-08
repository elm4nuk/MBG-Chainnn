// Pindai QR dengan kamera (jsQR) + kode manual (desain Figma 03 dan 16), dan label QR batch untuk dicetak dapur.
import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import { AppBar, Gambar } from './ui.jsx';
import { bidik, bidikGalat, ikonGalat, ikonKeyboard, toastSilang } from './aset.js';
import { kodeDariTeks } from '../lib/format.js';

/**
 * Periksa kode hasil pindai/ketik ke blockchain sebelum membuka detail.
 * Mengembalikan { batch } bila boleh dibuka, atau { galat } yang siap ditampilkan di layar pindai:
 * batch tidak terdaftar, batch untuk sekolah lain (bila `sekolahId` diisi), atau node tidak terjangkau.
 */
export async function periksaKodeBatch(klien, kode, { sekolahId } = {}) {
  try {
    const b = await klien.batch(kode);
    if (sekolahId && b.sekolahId !== sekolahId) {
      return { galat: {
        toast: 'QR tidak cocok dengan sekolahmu',
        judul: 'Batch ini bukan untuk sekolahmu',
        isi: `${b.kode} ditujukan ke ${b.sekolah}. Cek label wadah, lalu pindai ulang atau koreksi kode.`,
      } };
    }
    return { batch: b };
  } catch (e) {
    if (e.jenis === 'jaringan') {
      return { galat: {
        jaringan: true,
        toast: 'Koneksi terputus',
        judul: 'Belum bisa memeriksa kode',
        isi: `Jaringan MBG-Chain tidak terjangkau, jadi ${kode} belum diperiksa. Coba lagi saat sinyal pulih.`,
      } };
    }
    return { galat: {
      toast: 'Kode batch tidak ditemukan',
      judul: 'Batch tidak ditemukan',
      isi: `${kode} belum terdaftar di blockchain. Cek label wadah, lalu pindai ulang atau koreksi kode.`,
    } };
  }
}

/**
 * Layar pindai penuh: kamera + bidikan, petunjuk, dan sheet kode manual.
 * onKode(kode) boleh async; bila mengembalikan objek galat { toast, judul, isi, jaringan? } galat itu ditampilkan
 * di layar ini (bidikan merah, kolom kode merah, tombol "Pindai ulang" / "Coba lagi").
 */
export function PemindaiQR({ judul = 'Pindai QR batch', kembali, onKode, petunjuk = 'Arahkan kamera ke label QR pada wadah makanan' }) {
  const video = useRef(null);
  const kanvas = useRef(null);
  const cb = useRef(null);
  const [kamera, setKamera] = useState('memulai'); // memulai | aktif | tidakAda | ditolak
  const [putaran, setPutaran] = useState(0);       // naik tiap "Pindai ulang" agar pemindaian dimulai lagi
  const [manual, setManual] = useState('');
  const [galat, setGalat] = useState(null);
  const [memeriksa, setMemeriksa] = useState(null); // kode yang sedang diperiksa ke blockchain

  const buka = async (kode) => {
    setGalat(null);
    setMemeriksa(kode);
    setManual(kode);
    let hasil = null;
    try { hasil = await onKode(kode); } catch { hasil = { toast: 'Kode belum bisa dibuka', judul: 'Terjadi kendala', isi: 'Coba pindai ulang atau ketik kodenya lagi.' }; }
    setMemeriksa(null);
    if (hasil) setGalat({ ...hasil, kode });
  };
  cb.current = buka;

  useEffect(() => {
    let stream; let raf; let berhenti = false; let terakhir = 0;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setKamera('tidakAda'); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      } catch (e) {
        setKamera(e?.name === 'NotAllowedError' ? 'ditolak' : 'tidakAda');
        return;
      }
      if (berhenti) { stream.getTracks().forEach((t) => t.stop()); return; }
      const v = video.current;
      v.srcObject = stream;
      await v.play().catch(() => {});
      setKamera('aktif');
      const ctx = kanvas.current.getContext('2d', { willReadFrequently: true });
      const pindai = (t) => {
        if (berhenti) return;
        if (t - terakhir > 180 && v.readyState >= 2 && v.videoWidth) {
          terakhir = t;
          const w = 480; const h = Math.round((w * v.videoHeight) / v.videoWidth);
          kanvas.current.width = w; kanvas.current.height = h;
          ctx.drawImage(v, 0, 0, w, h);
          const hasil = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
          const kode = hasil && kodeDariTeks(hasil.data);
          if (kode) {
            berhenti = true; // berhenti sampai pengguna memilih "Pindai ulang"
            cb.current(kode);
            return;
          }
        }
        raf = requestAnimationFrame(pindai);
      };
      raf = requestAnimationFrame(pindai);
    })();
    return () => { berhenti = true; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, [putaran]);

  const kirimManual = (e) => {
    e.preventDefault();
    if (memeriksa) return;
    if (galat && !galat.format && galat.kode === kodeDariTeks(manual)) {
      if (galat.jaringan) { buka(galat.kode); return; }          // Coba lagi: kode yang sama
      setGalat(null); setManual(''); setPutaran((x) => x + 1);    // Pindai ulang: mulai dari awal
      return;
    }
    const kode = kodeDariTeks(manual);
    if (!kode) {
      setGalat({ format: true, judul: manual.trim() ? 'Format kode tidak dikenali' : 'Kode batch belum diisi', isi: 'Tulis seperti di label wadah, contoh B-0004.' });
      return;
    }
    buka(kode);
  };

  const merah = galat && !galat.format;
  const tombol = memeriksa ? 'Memeriksa kode…'
    : merah && galat.kode === kodeDariTeks(manual) ? (galat.jaringan ? 'Coba lagi' : 'Pindai ulang') : 'Buka batch';

  return (
    <>
      <AppBar gelap judul={judul} kembali={kembali} />
      <div className="pindai-kamera">
        <video ref={video} muted playsInline aria-hidden="true" style={{ display: kamera === 'aktif' && !merah ? 'block' : 'none' }} />
        <canvas ref={kanvas} hidden />
        {merah && <p className="pindai-toast" role="alert"><Gambar src={toastSilang} w={12} /><span>{galat.toast}</span></p>}
        <Gambar src={merah ? bidikGalat : bidik} w={260} className="bidik" />
        <p className="pindai-hint" role="status">
          {memeriksa ? `Memeriksa ${memeriksa} di blockchain…`
            : kamera === 'aktif' ? petunjuk
              : kamera === 'memulai' ? 'Menyalakan kamera…'
                : kamera === 'ditolak' ? 'Izin kamera ditolak. Ketik kode batch di bawah.'
                  : 'Kamera tidak tersedia di perangkat ini. Ketik kode batch di bawah.'}
        </p>
      </div>
      <form className="pindai-sheet" onSubmit={kirimManual} noValidate>
        <div className="grab" aria-hidden="true" />
        <div>
          <h2 id="judul-kode">Atau ketik kode batch</h2>
          <p className="sub">Kode tercetak di bawah QR pada label wadah.</p>
        </div>
        <label className={`kode-input${galat ? ' galat' : ''}`} htmlFor="kode-manual">
          <Gambar src={ikonKeyboard} w={20} h={14} />
          <span className="sr-only">Kode batch</span>
          <input id="kode-manual" placeholder="B-0004" value={manual} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={12}
            onChange={(e) => { setManual(e.target.value.toUpperCase()); if (galat) { if (!galat.format) setPutaran((x) => x + 1); setGalat(null); } }}
            aria-invalid={!!galat || undefined} aria-describedby={galat ? 'kode-galat' : undefined} />
        </label>
        {galat && (
          <div className="note bad" id="kode-galat" role="alert">
            <Gambar src={ikonGalat} w={18} />
            <span><b>{galat.judul}</b>{galat.isi}</span>
          </div>
        )}
        <button type="submit" className="btn primary block" disabled={!!memeriksa}>{tombol}</button>
      </form>
    </>
  );
}

export function LabelQR({ b }) {
  const [src, setSrc] = useState('');
  const url = `${window.location.origin}${window.location.pathname}#/verifikasi/${b.kode}`;
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 264, errorCorrectionLevel: 'M' }).then(setSrc).catch(() => setSrc(''));
  }, [url]);
  return (
    <div className="label-qr">
      {src ? <img src={src} alt={`QR batch ${b.kode}`} /> : <div style={{ width: 132, height: 132 }} />}
      <div>
        <div className="label-eyebrow">MBG-CHAIN · LABEL BATCH</div>
        <div className="kode">{b.kode}</div>
        <p><b>{b.porsi} porsi</b> untuk {b.sekolah}</p>
        <p>{b.menu}</p>
        <p className="muted">{b.dapur} · pindai untuk verifikasi</p>
      </div>
    </div>
  );
}
