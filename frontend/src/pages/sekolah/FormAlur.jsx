// Sheet isian alur PIC sekolah (Figma 05, 09, 13): terima, sajikan, tolak. Hanya mengumpulkan isian;
// pemeriksaan aturan ada di lib/aturan.js dan keputusan akhir tetap di smart contract.
import { ALASAN, durasi, jam, teksBatas } from '../../lib/format.js';
import { alasanTersedia } from '../../lib/aturan.js';
import { Galat, Overlay, Pesan, Stepper } from '../../components/ui.jsx';
import { ikonInfoKuning } from '../../components/aset.js';
import { PilihFoto } from '../../components/FotoBukti.jsx';

const angka = (v) => parseInt(String(v), 10) || 0;

export const CEK_KONDISI = [
  'Wadah tertutup dan tidak rusak',
  'Aroma, warna, dan tekstur normal',
  'Tidak ada tanda basi atau kontaminasi',
];

export function SheetTerima({ b, porsi, setPorsi, foto, setFoto, galat, onTinjau, onBatal }) {
  const n = angka(porsi);
  return (
    <Overlay onTutup={onBatal} label={`Terima batch ${b.kode}`}>
      <div className="sheet-kepala">
        <h2>Terima batch {b.kode}</h2>
        <p className="sub">Hitung porsi yang benar-benar tiba di sekolah.</p>
      </div>
      <div className="field">
        <label htmlFor="porsi">Jumlah porsi diterima</label>
        <Stepper id="porsi" label="porsi diterima" value={porsi} onChange={(v) => setPorsi(String(v))} maks={b.porsi} invalid={!!galat.porsi} describedBy="porsi-bantu" />
        <div className="bantu-baris">
          <span id="porsi-bantu">Dikirim dapur: {b.porsi} porsi</span>
          <button type="button" className="chip-aksi" onClick={() => setPorsi(String(b.porsi))}>Semua tiba ({b.porsi})</button>
        </div>
        {galat.porsi && <Galat>{galat.porsi}</Galat>}
      </div>
      {n > 0 && n < b.porsi && (
        <Pesan jenis="warn" gambar={ikonInfoKuning}>Kurang {b.porsi - n} porsi dari yang dikirim. Selisih ini ikut tercatat dan bisa ditelusuri pengawas.</Pesan>
      )}
      <PilihFoto id="foto-terima" label="Foto ompreng saat tiba" nilai={foto} onChange={setFoto} galat={galat.foto}
        petunjuk="Disarankan, terutama kalau porsi kurang atau wadah rusak. Sidik jari foto dicatat di blockchain." />
      <button type="button" className="btn primary block" onClick={onTinjau}>Tinjau penerimaan</button>
      <button type="button" className="btn teks block" onClick={onBatal}>Batal</button>
    </Overlay>
  );
}

export function SheetSajikan({ b, k, porsi, setPorsi, cek, setCek, galat, onTinjau, onBatal, onTolak }) {
  const lewat = k.kode === 3;
  return (
    <Overlay onTutup={onBatal} label={`Sajikan batch ${b.kode}`}>
      <div className="sheet-kepala">
        <div className="baris">
          <h2 className="grow">Sajikan batch {b.kode}</h2>
          <span className={`chip-sisa ${lewat ? 'bad' : k.kode === 2 ? 'warn' : 'ok'}`}>{lewat ? `Lewat ${durasi(k.lewat)}` : `Sisa ${durasi(k.sisa)}`}</span>
        </div>
        <p className="sub">{b.menu}</p>
      </div>
      <fieldset className="cek-kotak" aria-describedby={galat.cek ? 'cek-galat' : undefined}>
        <legend>Cek kondisi dulu</legend>
        {CEK_KONDISI.map((t, i) => (
          <label key={t} className="cek">
            <input type="checkbox" checked={cek[i]} onChange={(e) => setCek(cek.map((c, j) => (j === i ? e.target.checked : c)))} />
            <span className="cek-kotak-ikon" aria-hidden="true" />
            <span>{t}</span>
          </label>
        ))}
        <p className="cek-tolak">Ada yang tidak sesuai? <button type="button" onClick={onTolak}>Pilih Tolak batch.</button></p>
      </fieldset>
      {galat.cek && <div id="cek-galat"><Galat>{galat.cek}</Galat></div>}
      <div className="field">
        <label htmlFor="porsi">Jumlah porsi disajikan</label>
        <Stepper id="porsi" label="porsi disajikan" value={porsi} onChange={(v) => setPorsi(String(v))} maks={b.porsiDiterima} invalid={!!galat.porsi} describedBy="porsi-bantu" />
        {galat.porsi ? <div id="porsi-bantu"><Galat>{galat.porsi}</Galat></div>
          : <p className="help" id="porsi-bantu">Maksimal {b.porsiDiterima} porsi, sesuai jumlah yang diterima.</p>}
      </div>
      {galat.waktu && <Pesan judul={`Batas ${teksBatas()} sudah lewat`}>Batas konsumsi {jam(k.batas)} terlewat saat form ini terbuka. Batch tidak bisa disajikan; catat penolakan.</Pesan>}
      <button type="button" className="btn primary block" onClick={onTinjau}>Tinjau penyajian</button>
      <button type="button" className="btn teks block" onClick={onBatal}>Batal</button>
    </Overlay>
  );
}

const KET_ALASAN = (kode, lewat, batas) => ({
  1: lewat ? `Tersedia karena batas ${jam(batas)} sudah lewat` : `Baru tersedia setelah batas ${jam(batas)} lewat`,
  2: 'Basi, rusak, berbau, atau terkontaminasi',
  3: 'Jelaskan di catatan',
}[kode]);

export function SheetTolak({ b, k, alasan, setAlasan, porsi, setPorsi, catatan, setCatatan, foto, setFoto, galat, onTinjau, onBatal }) {
  const lewat = k.kode === 3;
  return (
    <Overlay onTutup={onBatal} label={`Tolak batch ${b.kode}`}>
      <div className="sheet-kepala">
        <h2>Tolak batch {b.kode}</h2>
        <p className="sub">Makanan ditahan dan tidak dibagikan ke siswa.</p>
      </div>
      <fieldset className="opts" aria-describedby={galat.alasan ? 'alasan-galat' : undefined}>
        <legend>Alasan penolakan</legend>
        {ALASAN.map((a) => {
          const bisa = alasanTersedia(a.kode, lewat);
          return (
            <label key={a.kode} className={`opt${bisa ? '' : ' mati'}`}>
              <input type="radio" name="alasan" value={a.kode} checked={alasan === a.kode} disabled={!bisa} onChange={() => setAlasan(a.kode)} />
              <span className="opt-radio" aria-hidden="true" />
              <span className="opt-teks"><b>{a.teks}</b><small>{KET_ALASAN(a.kode, lewat, k.batas)}</small></span>
            </label>
          );
        })}
      </fieldset>
      {galat.alasan && <div id="alasan-galat"><Galat>{galat.alasan}</Galat></div>}
      <div className="field">
        <label htmlFor="porsi">Jumlah porsi ditolak</label>
        <Stepper id="porsi" kecil label="porsi ditolak" value={porsi} onChange={(v) => setPorsi(String(v))} maks={b.porsiDiterima} invalid={!!galat.porsi} describedBy="porsi-bantu" />
        {galat.porsi ? <div id="porsi-bantu"><Galat>{galat.porsi}</Galat></div>
          : <p className="help" id="porsi-bantu">Semua porsi yang diterima (maks. {b.porsiDiterima}).</p>}
      </div>
      <div className="field">
        <label htmlFor="catatan">Catatan <span className="opsional">opsional</span></label>
        <textarea id="catatan" placeholder="Contoh: wadah tiba terlambat dari jadwal" value={catatan} onChange={(e) => setCatatan(e.target.value)} maxLength={200} />
      </div>
      <PilihFoto id="foto-tolak" label="Foto kondisi makanan" wajib nilai={foto} onChange={setFoto} galat={galat.foto}
        petunjuk="Foto bagian yang basi, rusak, atau label jam yang terlewat. Sidik jari foto dicatat di blockchain." />
      <button type="button" className="btn danger-solid block" onClick={onTinjau}>Tinjau penolakan</button>
      <button type="button" className="btn teks block" onClick={onBatal}>Batal</button>
    </Overlay>
  );
}
