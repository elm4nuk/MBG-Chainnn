// Cegah kunci privat ikut ter-commit. Dipanggil hook .githooks/pre-commit dan bisa dijalankan manual:
//   npm run cek:rahasia
// Kalau gitleaks terpasang, dipakai juga. Pemeriksaan sederhana di bawah tetap jalan walau gitleaks tidak ada.
import { execFileSync, spawnSync } from 'node:child_process';

const git = (...a) => execFileSync('git', a, { encoding: 'utf8' });
const berkas = git('diff', '--cached', '--name-only', '--diff-filter=ACMR').split('\n').filter(Boolean);
const masalah = [];

for (const f of berkas) {
  if (/(^|\/)\.env(\.|$)/.test(f) && !f.endsWith('.env.example')) masalah.push(`${f}: file .env tidak boleh di-commit`);
  if (/\.(pem|key|keystore)$|(^|\/)keystore/i.test(f)) masalah.push(`${f}: file kunci/sertifikat tidak boleh di-commit`);
}
// Baris baru yang berisi 64 digit hex (bentuk kunci privat Ethereum) pada nama variabel kunci/secret.
const tambahan = git('diff', '--cached', '-U0').split('\n').filter((b) => b.startsWith('+') && !b.startsWith('+++'));
for (const b of tambahan) {
  if (/(key|kunci|secret|private|mnemonic)[^\n]{0,40}0x[0-9a-fA-F]{64}/i.test(b) || /AKUN_DEMO_KEYS\s*=\s*\S/.test(b)) {
    masalah.push(`baris mirip kunci privat: ${b.slice(0, 40)}…`);
  }
}

const gitleaks = spawnSync('gitleaks', ['protect', '--staged', '--redact', '--no-banner'], { stdio: 'inherit' });
if (gitleaks.error?.code !== 'ENOENT' && gitleaks.status !== 0) masalah.push('gitleaks menemukan kemungkinan rahasia (lihat di atas)');

if (masalah.length) {
  console.error('✗ Commit dihentikan, ada yang mirip rahasia:\n  - ' + masalah.join('\n  - '));
  process.exit(1);
}
console.log(`✔ cek rahasia: ${berkas.length} file staged aman${gitleaks.error ? ' (gitleaks tidak terpasang, hanya cek sederhana)' : ''}`);
