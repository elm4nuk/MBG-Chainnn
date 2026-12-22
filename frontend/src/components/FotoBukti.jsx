// Foto bukti lapangan. PilihFoto = isian kamera di form (dapur, sekolah, insiden). FotoLapangan = galeri di halaman
// detail: foto dibaca dari database, lalu dicocokkan dengan hash yang tercatat di blockchain.
import { useId, useRef, useState } from 'react';
import { useMuat, useSesi } from '../lib/sesi.jsx';
import { LABEL_TAHAP, kompresFoto } from '../lib/fotoBukti.js';
import { jam, pendek } from '../lib/format.js';
import { Galat, Ikon, Overlay, Pesan, Skeleton, TautanEtherscan } from './ui.jsx';

const kb = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

/**
 * Isian foto. nilai = { blob, url, ukuran } | null. Membuka kamera belakang di HP (capture), atau galeri di laptop.
 * Foto dikompres di perangkat sebelum diunggah, dan metadata lokasi (EXIF) ikut terbuang.
 */
export function PilihFoto({ id, label, wajib, nilai, onChange, galat, petunjuk }) {
  const idAuto = useId();
  const idInput = id || `foto-${idAuto}`;
  const input = useRef(null);
  const [proses, setProses] = useState(false);
  const [galatLokal, setGalatLokal] = useState('');

  async function pilih(e) {
    const berkas = e.target.files?.[0];
    e.target.value = ''; // supaya memilih foto yang sama lagi tetap memicu onChange
    if (!berkas) return;
    setProses(true); setGalatLokal('');
    try {
      const blob = await kompresFoto(berkas);
      // URL pratinjau lama dilepas saat diganti. Tidak dilepas saat isian ditutup: layar Tinjau masih memakainya.
      if (nilai?.url) URL.revokeObjectURL(nilai.url);
      onChange({ blob, url: URL.createObjectURL(blob), ukuran: blob.size });
    } catch (err) {
      setGalatLokal(err.message);
    } finally {
      setProses(false);
    }
  }
  const pesanGalat = galatLokal || galat;
  return (
    <div className="field foto-isian">
      <span className="label-foto" id={`${idInput}-label`}>{label} {wajib ? <span aria-hidden="true">*</span> : <span className="opsional">opsional</span>}</span>
      {nilai ? (
        <div className="foto-pratinjau">
          <img src={nilai.url} alt={`Pratinjau ${label.toLowerCase()}`} />
          <div className="foto-pratinjau-aksi">
            <span className="help">Siap diunggah · {kb(nilai.ukuran)}</span>
            <button type="button" className="chip-aksi" onClick={() => input.current?.click()}>Ganti foto</button>
            {!wajib && <button type="button" className="chip-aksi" onClick={() => { URL.revokeObjectURL(nilai.url); onChange(null); }}>Hapus</button>}
          </div>
        </div>
      ) : (
        <button type="button" className={`foto-ambil${pesanGalat ? ' invalid' : ''}`} onClick={() => input.current?.click()} disabled={proses}
          aria-describedby={`${idInput}-bantu`} aria-busy={proses || undefined}>
          {proses ? <span className="putar" aria-hidden="true" /> : <Ikon n="kamera" />}
          <span>{proses ? 'Memproses foto…' : 'Ambil foto'}</span>
        </button>
      )}
      <input ref={input} id={idInput} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only"
        aria-labelledby={`${idInput}-label`} onChange={pilih} tabIndex={-1} />
      {pesanGalat ? <Galat>{pesanGalat}</Galat>
        : <p className="help" id={`${idInput}-bantu`}>{petunjuk || 'Foto disimpan di database. Yang dicatat di blockchain hanya sidik jarinya (hash), jadi foto tidak bisa diganti diam-diam.'} Jangan memotret wajah siswa.</p>}
    </div>
  );
}

/** Kartu satu foto: gambar dari database + lencana kecocokan dengan hash di blockchain. */
function KartuFoto({ item, onBuka, perbesar }) {
  const { bukti } = useSesi();
  const { data: f, loading, error } = useMuat(() => bukti.ambil(item.hashFoto), [item.hashFoto]);
  let lencana;
  if (loading) lencana = <span className="chip netral">Memeriksa…</span>;
  else if (error) lencana = <span className="chip warn"><Ikon n="alert" />Gagal dimuat</span>;
  else if (!f) lencana = <span className="chip warn"><Ikon n="alert" />Foto tidak ada di database</span>;
  else if (f.cocok) lencana = <span className="chip ok"><Ikon n="shield" />Cocok dengan blockchain</span>;
  else lencana = <span className="chip bad"><Ikon n="x" />Tidak cocok: foto diubah</span>;
  return (
    <li className="foto-kartu">
      {f?.url && !perbesar ? (
        <a className="foto-gambar" href={f.url} target="_blank" rel="noopener noreferrer" aria-label={`Buka foto ${LABEL_TAHAP[item.tahap].toLowerCase()} di tab baru`}>
          <img src={f.url} alt="" loading="lazy" />
        </a>
      ) : f?.url ? (
        <button type="button" className="foto-gambar" onClick={() => onBuka({ ...item, ...f })} aria-label={`Perbesar foto ${LABEL_TAHAP[item.tahap].toLowerCase()}`}>
          <img src={f.url} alt={`Foto bukti ${LABEL_TAHAP[item.tahap].toLowerCase()}`} loading="lazy" />
        </button>
      ) : <div className="foto-gambar kosong" aria-hidden="true"><Ikon n="kamera" /></div>}
      <div className="foto-ket">
        <b>{LABEL_TAHAP[item.tahap]}{item.waktu ? ` · ${jam(item.waktu)}` : ''}</b>
        {lencana}
        <span className="mono help" title={item.hashFoto}>SHA-256 {pendek(item.hashFoto, 8, 6)}</span>
      </div>
    </li>
  );
}

/**
 * Galeri foto bukti satu batch. Sumber kebenaran = hash di blockchain (event kontrak): hanya foto yang hash-nya
 * tercatat yang ditampilkan, lalu fotonya diambil dari database dan di-hash ulang di browser.
 */
export function FotoLapangan({ b, perbesar = true }) {
  const { klien } = useSesi();
  const [buka, setBuka] = useState(null);
  const { data, loading, error, reload } = useMuat(async () => {
    const daftar = await klien.hashFotoBatch(b.id);
    const waktu = { masak: b.waktuMasak, terima: b.riwayat.find((r) => r.tahap === 'Diterima sekolah')?.waktu, tolak: b.status === 5 ? b.riwayat.at(-1)?.waktu : 0 };
    return daftar.map((x) => ({ ...x, waktu: waktu[x.tahap] || 0 }));
  }, [b.id, b.status, b.jumlahInsiden]);

  return (
    <section className="card foto-lapangan" aria-labelledby={`foto-${b.id}`}>
      <h3 id={`foto-${b.id}`}>Foto bukti lapangan</h3>
      {loading && !data && <Skeleton n={1} teks="Mencocokkan foto dengan blockchain…" />}
      {error && <Pesan>{error.message} <button type="button" className="inline-action" onClick={() => reload()}>Coba lagi</button></Pesan>}
      {data && (data.length ? (
        <>
          <p className="help">Foto tersimpan di database. Lencana hijau berarti sidik jari foto sama persis dengan yang tercatat di blockchain.</p>
          <ul className="foto-daftar">{data.map((x) => <KartuFoto key={`${x.tahap}-${x.txHash}`} item={x} onBuka={setBuka} perbesar={perbesar} />)}</ul>
        </>
      ) : <p className="muted" style={{ margin: 0 }}>{b.status === 0 ? 'Foto pertama diambil dapur saat mencatat selesai masak.' : 'Belum ada foto bukti untuk batch ini.'}</p>)}
      {buka && (
        <Overlay jenis="dialog" label={`Foto ${LABEL_TAHAP[buka.tahap]}`} onTutup={() => setBuka(null)}>
          <h2>{LABEL_TAHAP[buka.tahap]} · {b.kode}</h2>
          <img className="foto-besar" src={buka.url} alt={`Foto bukti ${LABEL_TAHAP[buka.tahap].toLowerCase()} batch ${b.kode}`} />
          <dl className="kv">
            <dt>Status</dt><dd>{buka.cocok ? 'Cocok dengan hash di blockchain' : 'TIDAK cocok: foto di database berbeda dari yang dicatat'}</dd>
            <dt>SHA-256</dt><dd className="mono pecah">{buka.hashFoto}</dd>
            <dt>Transaksi</dt><dd><TautanEtherscan nilai={buka.txHash}><span className="mono">{pendek(buka.txHash, 10, 6)}</span></TautanEtherscan></dd>
            <dt>Ukuran</dt><dd>{kb(buka.ukuran)}</dd>
          </dl>
          <button type="button" className="btn secondary block" onClick={() => setBuka(null)} data-autofocus>Tutup</button>
        </Overlay>
      )}
    </section>
  );
}
