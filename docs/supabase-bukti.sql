-- Skema database foto bukti MBG-Chain (Supabase). Jalankan SEKALI di Supabase → SQL Editor → New query → Run.
-- Foto disimpan di Storage bucket privat "bukti-foto"; tabel ini menyimpan data fotonya. Blockchain hanya menyimpan
-- kolom `hash` (SHA-256 foto) di event kontrak, jadi foto yang diganti diam-diam akan terdeteksi "tidak cocok".
-- Akses HANYA lewat server (/api/bukti di Vercel, memakai secret key). Browser tidak pernah bicara langsung ke Supabase.

create table if not exists public.bukti_foto (
  id          bigint generated always as identity primary key,
  chain_id    integer     not null,                       -- 11155111 = Sepolia
  kontrak     text        not null,                       -- alamat kontrak MBGChain (huruf kecil): deploy ulang = data terpisah
  batch_id    integer     not null check (batch_id > 0),
  tahap       text        not null check (tahap in ('masak', 'terima', 'tolak', 'insiden')),
  hash        text        not null check (hash ~ '^0x[0-9a-f]{64}$'),
  path        text        not null,                       -- lokasi berkas di bucket bukti-foto
  tipe        text        not null check (tipe in ('image/jpeg', 'image/png', 'image/webp')),
  ukuran      integer     not null check (ukuran > 0 and ukuran <= 1500000),
  akun        text        not null,                       -- alamat akun demo pengunggah (bukan nama/NIK)
  dibuat_pada timestamptz not null default now(),
  unique (kontrak, batch_id, tahap, hash)                 -- unggah ulang foto yang sama tidak membuat baris ganda
);
create index if not exists bukti_foto_batch on public.bukti_foto (kontrak, batch_id);
create index if not exists bukti_foto_hash  on public.bukti_foto (kontrak, hash);

-- RLS aktif TANPA policy: kunci publik (anon/publishable) tidak bisa membaca atau menulis apa pun.
-- Secret key di server melewati RLS, jadi /api/bukti tetap bisa bekerja.
alter table public.bukti_foto enable row level security;

-- Project Supabase baru tidak otomatis memberi hak akses tabel ke role API. Server hanya boleh MEMBACA dan MENAMBAH
-- (tanpa update/delete): catatan bukti bersifat tambah-saja, seperti blockchain-nya.
revoke all on public.bukti_foto from anon, authenticated;
grant select, insert on public.bukti_foto to service_role;

-- Bucket privat untuk berkas foto (maks 1,5 MB, hanya gambar).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bukti-foto', 'bukti-foto', false, 1500000, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
