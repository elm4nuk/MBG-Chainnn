// Komponen bersama semua peran. Sistem visual mengikuti Figma "MBG-Chain - Prototype Hi-Fi (MVP) v2":
// toska, Nunito Sans, badge status, kartu batch, hero waktu, riwayat, sheet, dan bilah aksi.
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useSesi } from '../lib/sesi.jsx';
import { KELAYAKAN, NADA_KELAYAKAN, durasi, durasiBesar, jam, kelayakan, namaDepan, sapaan, sebutanPeran, statusBatch, tanggal, teksBatas, diTestnet, urlEtherscan } from '../lib/format.js';
import {
  badgeAman, badgeDisajikan, badgeDitolak, badgeLewat, badgeMendekati, badgePerjalanan, kembaliGelap, kembaliTerang,
  penandaAktif, penandaAktifMerah, penandaSelesai, stepperTambah52Nonaktif, stepperTambah56,
  tabBeranda, tabLapor, tabProfil, tabRiwayat,
} from './aset.js';

const PATH = {
  back: '<path d="M15 18l-6-6 6-6"/>',
  chev: '<path d="M9 18l6-6-6-6"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h3v-3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  home: '<path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  kalender: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M9 15l2 2 4-4"/>',
  flag: '<path d="M4 22V4M4 4h13l-2 4 2 4H4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  bowl: '<path d="M3 11h18a9 9 0 0 1-18 0z"/><path d="M8 7.5c0-1.5 1-2 1-3.5M12 7.5c0-1.5 1-2 1-3.5M16 7.5c0-1.5 1-2 1-3.5"/>',
  tray: '<path d="M3 13l3-8h12l3 8"/><path d="M3 13v6h18v-6h-5l-1.5 2h-5L8 13z"/>',
  truck: '<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7z"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
  building: '<path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M3 21h18M8 7h4M8 11h4M8 15h4"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  printer: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>',
  panah: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  sekolah: '<path d="M3 10l9-5 9 5-9 5z"/><path d="M7 12.2V17c0 1 2.2 2.5 5 2.5s5-1.5 5-2.5v-4.8"/>',
  kamera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
};

export function Ikon({ n, ...p }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p} dangerouslySetInnerHTML={{ __html: PATH[n] }} />;
}

/** Aset vektor Figma sebagai gambar dekoratif (teks di sebelahnya yang dibaca pembaca layar). */
export function Gambar({ src, w, h, className }) {
  return <img src={src} width={w} height={h ?? w} alt="" aria-hidden="true" draggable={false} className={className} />;
}

// Glyph menu dari Figma (satu warna); diwarnai lewat mask supaya mengikuti keadaan aktif/nonaktif.
const GLYPH_MENU = { home: tabBeranda, history: tabRiwayat, flag: tabLapor, user: tabProfil };
export function IkonMenu({ n }) {
  return GLYPH_MENU[n]
    ? <span className="ikon-m" aria-hidden="true" style={{ '--m': `url("${GLYPH_MENU[n]}")` }} />
    : <Ikon n={n} />;
}

export function Halaman({ lebar, gelap, children }) {
  return <div className={`shell${lebar ? ' lebar' : ''}${gelap ? ' gelap' : ''}`}>{children}</div>;
}

/** App bar halaman turunan: tombol Kembali bulat, judul, dan satu baris keterangan di bawahnya. */
export function AppBar({ judul, eyebrow, sub, kembali, kunci, kanan, gelap }) {
  const nav = useNavigate();
  const ket = sub || eyebrow;
  return (
    <header className={`bar${gelap ? ' gelap' : ''}`}>
      {kembali && (
        <button type="button" className="kembali" aria-label="Kembali" disabled={kunci} onClick={() => (typeof kembali === 'function' ? kembali() : nav(kembali))}>
          <Gambar src={gelap ? kembaliGelap : kembaliTerang} w={44} />
        </button>
      )}
      <div className="grow">
        <h1 className="title">{judul}</h1>
        {ket && <p className="bar-sub">{ket}</p>}
      </div>
      {kanan}
    </header>
  );
}

/** Kepala beranda bergradien: sapaan, nama organisasi, dan status sinkron jam blockchain. */
export function KepalaBeranda({ judul, kanan }) {
  const { profil, sekarang, jamSinkron, detak } = useSesi();
  void detak; // jam di pil ikut berdetak
  const now = sekarang();
  return (
    <header className="kepala">
      <div className="kepala-isi">
        <div className="kepala-baris">
          <div className="grow">
            <p className="kepala-sapa">{sapaan(now)}, {namaDepan(profil.nama)} · {sebutanPeran(profil)}</p>
            <h1 className="kepala-judul">{judul ?? profil.organisasi}</h1>
          </div>
          {kanan}
        </div>
        <p className={`pil-sinkron${jamSinkron ? '' : ' putus'}`}>
          <span className="titik" aria-hidden="true" />
          <span>{tanggal(now)} · {jam(now)} · {jamSinkron ? 'jam blockchain tersinkron' : 'jam blockchain belum tersinkron'}</span>
        </p>
      </div>
    </header>
  );
}

/** Menu bawah untuk HP. Di tablet dan desktop navigasi pindah ke sidebar (TataLetak), menu ini disembunyikan. */
export function TabBar({ items }) {
  return (
    <nav className="tabs" style={{ '--n': items.length }} aria-label="Menu utama">
      {items.map((t) => (
        <NavLink key={t.ke} to={t.ke} end className="tab">
          <IkonMenu n={t.ikon} /><span>{t.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

/** Badge status. `gambar` = ikon 14 px dari Figma; `ikon` = glyph bawaan untuk status di luar desain. */
export function Chip({ nada = 'netral', ikon, gambar, children }) {
  return <span className={`chip ${nada}`}>{gambar ? <Gambar src={gambar} w={14} /> : ikon && <Ikon n={ikon} />}{children}</span>;
}

const BADGE_KELAYAKAN = [null, badgeAman, badgeMendekati, badgeLewat];

export function ChipKelayakan({ kode }) {
  return <Chip nada={NADA_KELAYAKAN[kode]} gambar={BADGE_KELAYAKAN[kode]} ikon="clock">{KELAYAKAN[kode]}</Chip>;
}

const BADGE_STATUS = [null, null, badgePerjalanan, null, badgeDisajikan, badgeDitolak];
const IKON_STATUS = ['clock', 'tray', 'truck', 'sekolah', 'check', 'x'];

export function ChipStatus({ b }) {
  const s = statusBatch(b);
  return <Chip nada={s.nada} gambar={BADGE_STATUS[b.status]} ikon={IKON_STATUS[b.status]}>{s.teks}</Chip>;
}

/**
 * Badge untuk satu batch. Status batch dan kelayakan waktu adalah dua hal terpisah:
 * batch dalam perjalanan menampilkan statusnya, ditambah kelayakan bila sudah mendekati/lewat batas;
 * batch yang sudah di sekolah menampilkan kelayakan; batch selesai menampilkan hasil akhirnya.
 */
export function ChipBatch({ b, k }) {
  if (b.status >= 4 || b.status === 0) return <ChipStatus b={b} />;
  if (b.status === 2) return <><ChipStatus b={b} />{k.kode >= 2 && <ChipKelayakan kode={k.kode} />}</>;
  return <ChipKelayakan kode={k.kode} />;
}

/** Hero waktu: sisa waktu sampai batas konsumsi (atau hasil akhir batch), dengan garis kemajuan sampai batas konsumsi. */
export function Hero({ b, k }) {
  if (b.status === 4 || b.status === 5) {
    const ok = b.status === 4;
    const akhir = b.riwayat.at(-1);
    return (
      <section className={`hero ${ok ? 'ok' : 'bad'}`}>
        <div className="hero-badge"><ChipStatus b={b} /></div>
        <p className="big"><span>{b.porsiSelesai} porsi</span> <small>{ok ? 'disajikan' : 'ditolak'}</small></p>
        <p className="hero-ket">{ok ? `Dicatat pukul ${jam(akhir?.waktu)} oleh ${akhir?.oleh}` : `Alasan: ${b.alasanTolak} · dicatat pukul ${jam(akhir?.waktu)}`}</p>
      </section>
    );
  }
  if (!b.waktuMasak) {
    return (
      <section className="hero netral">
        <div className="hero-badge"><ChipStatus b={b} /></div>
        <p className="big teks"><span>Belum dimasak</span></p>
        <p className="hero-ket">Hitungan batas {teksBatas()} dimulai saat dapur mencatat selesai masak.</p>
      </section>
    );
  }
  const lewat = k.kode === 3;
  const nada = b.status === 2 && k.kode === 1 ? 'pend' : NADA_KELAYAKAN[k.kode];
  const d = durasiBesar(lewat ? k.lewat : k.sisa, lewat);
  return (
    <section className={`hero ${nada}`}>
      <div className="hero-badge"><ChipBatch b={b} k={k} /></div>
      <p className="big"><span>{d.besar}</span> <small>{d.satuan}</small></p>
      <p className="hero-ket">{lewat
        ? `Batas konsumsi ${jam(k.batas)} sudah lewat. Jangan sajikan makanan ini ke siswa.`
        : `Batas konsumsi ${jam(k.batas)} · ${teksBatas()} sejak selesai masak ${jam(b.waktuMasak)}`}</p>
      <div className="meter" aria-hidden="true"><i style={{ width: `${k.persen}%` }} /></div>
      <div className="meter-lbl"><span>{jam(b.waktuMasak)} selesai masak</span><span>{jam(k.batas)} batas</span></div>
    </section>
  );
}

/** Kartu info batch. `sekolahku`: beri penanda bahwa sekolah tujuan adalah sekolah pengguna. `ringkas`: tanpa baris Dapur. */
export function InfoBatch({ b, sekolahku, ringkas }) {
  const terima = b.riwayat.find((r) => r.tahap === 'Diterima sekolah');
  const ambil = b.riwayat.find((r) => r.tahap === 'Diambil kurir');
  return (
    <section className="card info">
      <dl>
        <div><dt>Menu</dt><dd>{b.menu}</dd></div>
        {terima
          ? <div><dt>Porsi diterima</dt><dd>{b.porsiDiterima} porsi{b.porsiDiterima !== b.porsi ? <span className="info-ket"> dari {b.porsi} yang dikirim</span> : null}</dd></div>
          : <div><dt>Porsi dikirim</dt><dd>{b.porsi} porsi</dd></div>}
        {!ringkas && <div><dt>Dapur</dt><dd>{b.dapur}</dd></div>}
        {ambil && !terima && <div><dt>Kurir</dt><dd>{ambil.oleh} · diambil {jam(ambil.waktu)}</dd></div>}
        {terima && <div><dt>Diterima</dt><dd>{jam(terima.waktu)} · {terima.oleh}</dd></div>}
        <div><dt>Sekolah tujuan</dt><dd>{b.sekolah}{sekolahku && <span className="pil-milik">Sekolahmu</span>}</dd></div>
      </dl>
    </section>
  );
}

const TAHAP = ['Didaftarkan', 'Selesai masak', 'Diambil kurir', 'Diterima sekolah'];

/** Riwayat tahap batch dari data kontrak. `pic`: pengguna adalah PIC sekolah tujuan (kalimat langkah berikutnya untuknya). */
export function Riwayat({ b, k, pic }) {
  const sudah = Object.fromEntries(b.riwayat.map((r) => [r.tahap, r]));
  const lewat = k?.kode === 3;
  const ketSelesai = (r) => {
    if (r.tahap === 'Didaftarkan') return r.oleh;
    if (r.tahap === 'Selesai masak') return `${r.oleh} · hitungan ${teksBatas()} dimulai`;
    if (r.tahap === 'Ditolak') return `${r.oleh} · ${r.porsi} porsi · ${b.alasanTolak}`;
    return `${r.oleh}${r.porsi ? ` · ${r.porsi} porsi` : ''}`;
  };
  const baris = TAHAP.map((t) => (sudah[t] ? { ...sudah[t], jenis: 'selesai' } : { tahap: t, jenis: 'belum' }));
  const akhir = sudah.Disajikan || sudah.Ditolak;
  baris.push(akhir ? { ...akhir, jenis: akhir.tahap === 'Ditolak' ? 'tolak' : 'selesai' } : { tahap: 'Disajikan / ditolak', jenis: 'belum' });
  const berikut = baris.find((r) => r.jenis === 'belum');
  if (berikut) {
    berikut.jenis = 'aktif';
    berikut.ket = 'Langkah berikutnya';
    if (berikut.tahap === 'Diterima sekolah' && pic) berikut.ket = 'Menunggu kamu · langkah berikutnya';
    if (berikut.tahap === 'Disajikan / ditolak') {
      berikut.tahap = lewat ? (pic ? 'Catat penolakan' : 'Menunggu penolakan dicatat') : (pic ? 'Sajikan atau tolak' : 'Disajikan / ditolak');
      berikut.ket = lewat ? 'Sajikan dinonaktifkan karena lewat batas' : (pic ? 'Menunggu keputusanmu' : 'Menunggu keputusan PIC sekolah');
      if (lewat) berikut.jenis = 'aktif-merah';
    }
  }
  return (
    <section className="card riwayat">
      <div className="riwayat-kepala"><h2>Riwayat batch</h2><span>Tercatat di blockchain</span></div>
      <ol className="langkah">
        {baris.map((r) => (
          <li key={r.tahap} className={`l-${r.jenis}`}>
            {r.jenis === 'selesai' && <Gambar src={penandaSelesai} w={24} />}
            {r.jenis === 'aktif' && <Gambar src={penandaAktif} w={24} />}
            {r.jenis === 'aktif-merah' && <Gambar src={penandaAktifMerah} w={24} />}
            {r.jenis === 'tolak' && <span className="penanda tolak" aria-hidden="true"><Ikon n="x" /></span>}
            {r.jenis === 'belum' && <span className="penanda belum" aria-hidden="true" />}
            <div>
              <b>{r.tahap}{r.waktu ? ` · ${jam(r.waktu)}` : ''}</b>
              <span>{r.waktu ? ketSelesai(r) : r.ket || 'Belum dicatat'}</span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Rute tombol Kembali di detail batch: halaman asal yang dititipkan lewat state tautan (mis. Riwayat), atau beranda peran. */
export const useAsal = (beranda) => useLocation().state?.dari || beranda;

/** Kartu batch di daftar: kode + badge di kiri, sisa waktu berwarna di kanan, lalu menu dan keterangan. */
export function ItemBatch({ b, k, ke, meta }) {
  const aktif = b.status > 0 && b.status < 4 && b.waktuMasak;
  const nada = !aktif ? 'netral' : k.kode === 1 ? (b.status === 2 ? 'ink' : 'ok') : NADA_KELAYAKAN[k.kode];
  return (
    <Link to={ke} className="item">
      <span className="item-atas">
        <span className="item-kiri">
          <b className="code">{b.kode}</b>
          <span className="item-badge"><ChipBatch b={b} k={k} /></span>
        </span>
        {aktif && (
          <span className={`time t-${nada}`}>
            {k.kode === 3 ? `Lewat ${durasi(k.lewat)}` : durasi(k.sisa)}
            <small>{b.status === 2 && k.kode !== 3 ? 'sisa · ' : ''}batas {jam(k.batas)}</small>
          </span>
        )}
      </span>
      <span className="menu">{b.menu}</span>
      {meta && <span className="meta">{meta}</span>}
    </Link>
  );
}

/** Ringkasan angka dari kontrak. nada: ok | warn | bad | pend | netral. */
export function Statistik({ label, items }) {
  return (
    <div className="stats" role="list" aria-label={label}>
      {items.map((x) => (
        // angka 0 tidak diberi warna peringatan: merah/kuning hanya bila memang ada yang perlu ditindak
        <div key={x.label} className={`stat ${x.nilai === 0 && (x.nada === 'bad' || x.nada === 'warn') ? 'netral' : x.nada || ''}`} role="listitem">
          <span>{x.label}</span><b>{x.nilai}</b>{x.ket && <small>{x.ket}</small>}
        </div>
      ))}
    </div>
  );
}

/** Detail batch: satu kolom di HP, dua kolom (utama | riwayat & bukti) di desktop. */
export function TataDetail({ utama, samping }) {
  return (
    <div className="detail-grid">
      <div className="kol-utama">{utama}</div>
      <div className="kol-samping">{samping}</div>
    </div>
  );
}

export function Kosong({ ikon = 'tray', judul, children }) {
  return (
    <div className="empty">
      <div className="ill"><Ikon n={ikon} /></div>
      <h2>{judul}</h2>
      {children && <p>{children}</p>}
    </div>
  );
}

export function Skeleton({ n = 3, teks = 'Memuat data dari blockchain…' }) {
  return (
    <>
      <p className="muted" role="status" style={{ margin: 0 }}>{teks}</p>
      {Array.from({ length: n }, (_, i) => (
        <div className="sk" aria-hidden="true" key={i}><i style={{ width: '40%' }} /><i style={{ width: '85%' }} /><i style={{ width: '60%' }} /></div>
      ))}
    </>
  );
}

export function Overlay({ jenis = 'sheet', onTutup, label, children }) {
  const ref = useRef(null);
  const tutupRef = useRef(onTutup);
  tutupRef.current = onTutup;
  useEffect(() => {
    const sebelumnya = document.activeElement;
    const daftar = () => [...(ref.current?.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])') || [])];
    (ref.current?.querySelector('[data-autofocus]') || daftar()[0])?.focus({ preventScroll: true });
    const tombol = (e) => {
      if (e.key === 'Escape' && tutupRef.current) { e.preventDefault(); tutupRef.current(); return; }
      if (e.key !== 'Tab') return;
      const fokus = daftar();
      if (!fokus.length) { e.preventDefault(); return; }
      const pertama = fokus[0];
      const terakhir = fokus.at(-1);
      if (e.shiftKey && (document.activeElement === pertama || !ref.current?.contains(document.activeElement))) { e.preventDefault(); terakhir.focus(); }
      else if (!e.shiftKey && document.activeElement === terakhir) { e.preventDefault(); pertama.focus(); }
    };
    window.addEventListener('keydown', tombol);
    return () => {
      window.removeEventListener('keydown', tombol);
      if (sebelumnya?.isConnected) sebelumnya.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div className={`overlay o-${jenis}`}>
      {onTutup
        ? <button type="button" className="scrim" aria-label="Tutup" onClick={onTutup} tabIndex={-1} />
        : <div className="scrim" aria-hidden="true" />}
      <div className="frame">
        <div ref={ref} className={jenis} role="dialog" aria-modal="true" aria-label={label}>
          {jenis === 'sheet' && <div className="grab" aria-hidden="true" />}
          {children}
        </div>
      </div>
    </div>
  );
}

/**
 * Pengisi jumlah porsi: tombol kurang/tambah 56 px dan angka besar yang juga bisa diketik.
 * Tombol dinonaktifkan di batas min/maks supaya isian tidak melewati aturan kontrak.
 */
export function Stepper({ id, value, onChange, invalid, describedBy, label = 'porsi', min = 0, maks, kecil }) {
  const angka = (v) => Math.max(0, parseInt(String(v).replace(/\D/g, ''), 10) || 0);
  const n = angka(value);
  const diMaks = maks != null && n >= maks;
  return (
    <div className={`stepper${kecil ? ' kecil' : ''}`}>
      <button type="button" className="st-btn kurang" aria-label={`Kurangi ${label}`} disabled={n <= min} onClick={() => onChange(Math.max(min, n - 1))}><i aria-hidden="true" /></button>
      <input id={id} inputMode="numeric" autoComplete="off" value={value} onChange={(e) => {
        if (/^\d{0,6}$/.test(e.target.value)) onChange(e.target.value);
      }}
        className={invalid ? 'invalid' : undefined} aria-invalid={invalid || undefined} aria-describedby={describedBy} />
      <button type="button" className="st-btn tambah" aria-label={`Tambah ${label}`} disabled={diMaks} onClick={() => onChange(maks != null ? Math.min(maks, n + 1) : n + 1)}>
        <Gambar src={diMaks ? stepperTambah52Nonaktif : stepperTambah56} w={56} />
      </button>
    </div>
  );
}

/** Kotak pesan. jenis: bad | warn | info. `judul` opsional (tebal di baris pertama). */
export function Pesan({ jenis = 'bad', ikon = 'alert', gambar, judul, children }) {
  return (
    <div className={`note ${jenis}`} role={jenis === 'bad' ? 'alert' : undefined}>
      {gambar ? <Gambar src={gambar} w={18} /> : <Ikon n={ikon} />}
      <span>{judul && <b>{judul}</b>}{children}</span>
    </div>
  );
}

export function Galat({ children }) {
  return <p className="err"><Ikon n="alert" /><span>{children}</span></p>;
}

/** Bilah aksi bawah: satu kalimat petunjuk dan tombol tindakan utama layar. */
export function BilahAksi({ petunjuk, bahaya, susun, kelas = '', children }) {
  return (
    <div className={`actions${susun ? ' susun' : ''}${kelas ? ` ${kelas}` : ''}`}>
      {petunjuk && <p className={`aksi-petunjuk${bahaya ? ' bahaya' : ''}`}>{petunjuk}</p>}
      <div className="aksi-tombol">{children}</div>
    </div>
  );
}

export function useToast() {
  const [teks, setTeks] = useState(null);
  const t = useRef(0);
  const tampil = (msg) => {
    setTeks(msg);
    clearTimeout(t.current);
    t.current = setTimeout(() => setTeks(null), 2600);
  };
  return [teks ? <div className="toast" role="status">{teks}</div> : null, tampil];
}

/** Hook kecil: kelayakan batch yang ikut berdetak bersama jam chain. */
export function useKelayakan() {
  const { sekarang, detak } = useSesi();
  void detak; // re-render tiap detak
  return (b) => kelayakan(b, sekarang());
}

export function InfoJaringan() {
  const { kontrak } = useSesi();
  if (!kontrak) return null;
  return (
    <p className="net">MBG-Chain {kontrak.jaringan} · chainId {kontrak.chainId} · kontrak{' '}
      <TautanEtherscan jenis="alamat" nilai={kontrak.address}>{kontrak.address.slice(0, 6)}…{kontrak.address.slice(-4)}</TautanEtherscan>
    </p>
  );
}

/** Tautan ke Sepolia Etherscan (tab baru). Di jaringan lokal hanya menampilkan isinya tanpa tautan. */
export function TautanEtherscan({ jenis = 'tx', nilai, label, children }) {
  const { kontrak } = useSesi();
  const url = urlEtherscan(kontrak, jenis, nilai);
  if (!url) return children ?? null;
  return (
    <a className="tautan-etherscan" href={url} target="_blank" rel="noopener noreferrer"
      aria-label={label || (jenis === 'tx' ? 'Lihat transaksi di Etherscan (tab baru)' : 'Lihat kontrak di Etherscan (tab baru)')}>
      {children ?? 'Lihat di Etherscan'}
    </a>
  );
}

/** Pita kecil di semua halaman mode testnet: jujur bahwa batas waktu dipercepat (angka dibaca dari kontrak). */
export function BannerTestnet() {
  const { kontrak } = useSesi();
  if (!diTestnet(kontrak)) return null;
  return (
    <p className="pita-testnet" role="note">
      <Ikon n="info" /><span>Demo di testnet Sepolia · batas konsumsi dipercepat jadi <b>{teksBatas()}</b> (aturan asli BGN 4 jam)</span>
    </p>
  );
}
