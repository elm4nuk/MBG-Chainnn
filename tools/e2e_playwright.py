"""Uji end-to-end aplikasi MBG-Chain (React + viem) di Chromium, terhadap blockchain Hardhat lokal.
Menjalankan alur semua peran dan menyimpan screenshot ke tools/shots/.

Persiapan (data harus segar):
  npm run chain            # terminal 1
  npm run deploy && npm run seed
  npm run app:build && (cd frontend && npx vite preview)   # http://127.0.0.1:4173
  pip install playwright && playwright install chromium
  python tools/e2e_playwright.py [URL_APLIKASI]
"""
import asyncio, json, os, pathlib, sys, time, urllib.request
from playwright.async_api import async_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4173'
OUT = pathlib.Path(__file__).parent / 'shots'
OUT.mkdir(exist_ok=True)
RPC = os.environ.get('MBG_RPC', 'http://127.0.0.1:8545')
HASIL = []
FOTO = pathlib.Path(__file__).resolve().parent.parent / 'frontend' / 'public' / 'contoh-foto'
BUKTI = pathlib.Path(os.environ['BUKTI_FOLDER']) if os.environ.get('BUKTI_FOLDER') else None
PHONE = dict(viewport={'width': 402, 'height': 874}, device_scale_factor=2)
DESK = dict(viewport={'width': 1180, 'height': 1040}, device_scale_factor=2)


def rpc(method, params=None):
    req = urllib.request.Request(RPC, data=json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': method, 'params': params or []}).encode(),
                                 headers={'content-type': 'application/json'})
    return json.loads(urllib.request.urlopen(req).read())['result']


_AKUN = {}


def akun(id_petugas):
    """Alamat akun petugas demo (dari akun-demo.json yang disajikan aplikasi)."""
    if not _AKUN:
        d = json.loads(urllib.request.urlopen(BASE + '/akun-demo.json').read())
        _AKUN.update({x['id']: x['akun'] for x in d['petugas']})
        _AKUN[d['admin']['id']] = d['admin']['akun']
    return _AKUN[id_petugas]


def nonce(id_petugas):
    """Jumlah transaksi akun yang sudah masuk blok: naik tepat 1 = tepat satu pencatatan."""
    return int(rpc('eth_getTransactionCount', [akun(id_petugas), 'latest']), 16)


async def putus_setelah_terkirim(route):
    """Koneksi putus di saat terburuk: transaksi sampai ke node dan masuk blok, tetapi jawabannya tidak pernah tiba."""
    if 'eth_sendTransaction' in (route.request.post_data or ''):
        await route.fetch()
        await route.abort()
    else:
        await route.continue_()


def catat(langkah, ok=True, ket=''):
    HASIL.append((langkah, ok, ket))
    print(('LULUS  ' if ok else 'GAGAL  ') + langkah + (f' — {ket}' if ket else ''), flush=True)


async def shot(page, nama, full=False):
    await page.wait_for_timeout(250)
    await page.screenshot(path=str(OUT / f'{nama}.png'), full_page=full)


async def masuk(browser, id_petugas, opsi=PHONE):
    ctx = await browser.new_context(**opsi)
    page = await ctx.new_page()
    page.on('pageerror', lambda e: print('PAGEERROR', e))
    await page.goto(BASE + '/#/masuk')
    await page.fill('#pid', id_petugas)
    await page.fill('#pw', 'mbgchain')
    await page.click('button[type=submit]')
    await page.wait_for_url(lambda u: '/masuk' not in u, timeout=15000)
    return ctx, page


async def konfirmasi_dan_tunggu(page, tombol, teks_tunggu, teks_hasil, nama_pending=None):
    dialog = page.get_by_role('dialog')
    scope = dialog if await dialog.count() else page
    await scope.get_by_role('button', name=tombol, exact=True).click()
    if nama_pending:
        await page.get_by_text(teks_tunggu).wait_for(timeout=8000)
        await shot(page, nama_pending)
    await page.get_by_role('heading', name=teks_hasil).wait_for(timeout=20000)


async def sekolah(browser):
    ctx = await browser.new_context(**PHONE)
    page = await ctx.new_page()
    page.on('pageerror', lambda e: print('PAGEERROR', e))
    await page.goto(BASE + '/#/masuk')
    await shot(page, 'masuk')
    await page.fill('#pid', 'PIC-RI03-021'); await page.fill('#pw', 'salah')
    await page.get_by_role('button', name='Masuk', exact=True).click()
    await page.get_by_text('Kata sandi salah.').wait_for()
    catat('Masuk: kata sandi salah ditolak')
    await page.fill('#pw', 'mbgchain')
    await page.get_by_role('button', name='Masuk', exact=True).click()
    await page.get_by_role('heading', name='Sudah diterima · 3').wait_for(timeout=15000)
    await shot(page, 'sekolah_beranda')
    banner = await page.locator('a.banner').count()
    catat('Beranda PIC: peringatan lewat batas dan mendekati batas', banner == 2, f'{banner} banner')

    await page.locator('a.item', has_text='B-0002').click()
    await page.wait_for_function('window.scrollY === 0')
    await page.get_by_role('button', name='Sajikan', exact=True).wait_for()
    await shot(page, 'sekolah_detail_mendekati')
    await page.get_by_role('button', name='Sajikan', exact=True).click()
    await page.fill('#porsi', '130')
    await page.get_by_role('button', name='Tinjau penyajian').click()
    await page.get_by_text('Tidak bisa lebih dari 120 porsi yang diterima.').wait_for()
    catat('Form penyajian menolak porsi di atas jumlah diterima')
    await page.fill('#porsi', '118')
    for cek in await page.get_by_role('checkbox').all():
        await cek.check()
    await shot(page, 'sekolah_form_sajikan')
    await page.get_by_role('button', name='Tinjau penyajian').click()
    await page.get_by_role('heading', name='Tinjau penyajian').wait_for()
    await shot(page, 'sekolah_tinjau')
    await konfirmasi_dan_tunggu(page, 'Konfirmasi penyajian', 'Mencatat penyajian…', 'Batch disajikan')
    await page.get_by_role('heading', name='Bukti transaksi').wait_for()
    await shot(page, 'sekolah_tercatat')
    catat('Sajikan B-0002: receipt, hash dan blok tampil')
    await page.get_by_role('button', name='Kembali ke Beranda').click()

    await page.locator('a.item', has_text='B-0001').click()
    await page.get_by_role('button', name='Catat penolakan').wait_for()
    await shot(page, 'sekolah_detail_kedaluwarsa')
    catat('Detail B-0001 lewat batas: Sajikan nonaktif', await page.get_by_role('button', name='Sajikan').is_disabled())
    await page.get_by_role('button', name='Catat penolakan').click()
    await page.fill('#catatan', 'Tiba setelah batas konsumsi')
    await page.get_by_role('button', name='Tinjau penolakan').click()
    await page.get_by_text('Foto kondisi makanan wajib dilampirkan').wait_for()
    catat('Penolakan tanpa foto ditahan di form (foto wajib)')
    await page.set_input_files('#foto-tolak', str(FOTO / 'tolak.jpg'))
    await page.locator('.foto-pratinjau img').wait_for()
    await shot(page, 'sekolah_form_tolak')
    await page.get_by_role('button', name='Tinjau penolakan').click()
    await page.get_by_role('heading', name='Tinjau penolakan').wait_for()
    catat('Layar tinjau penolakan menampilkan foto bukti', await page.locator('img.tinjau-foto').count() == 1)
    n0 = nonce('PIC-RI03-021')
    await page.route('**/rpc', putus_setelah_terkirim)
    await page.get_by_role('button', name='Konfirmasi penolakan').click()
    await page.get_by_text('Penolakan belum terkonfirmasi.').wait_for(timeout=15000)
    await shot(page, 'sekolah_belum_terkonfirmasi')
    catat('Jawaban node hilang setelah transaksi terkirim: layar tidak mengklaim "belum tercatat"', nonce('PIC-RI03-021') == n0 + 1)
    await page.unroute('**/rpc')
    await konfirmasi_dan_tunggu(page, 'Coba lagi', '', 'Penolakan tercatat')
    await page.get_by_text('tidak dikirim ulang').wait_for()
    await shot(page, 'sekolah_ditolak')
    catat('Coba lagi menampilkan bukti transaksi pertama, tanpa transaksi kedua (B-0001)', nonce('PIC-RI03-021') == n0 + 1, f'nonce {n0} → {nonce("PIC-RI03-021")}')
    await page.get_by_role('button', name='Kembali ke Beranda').click()

    await page.locator('a.item', has_text='B-0004').click()
    await page.get_by_role('button', name='Terima batch').click()
    await page.fill('#porsi', '120')
    await page.set_input_files('#foto-terima', str(FOTO / 'terima.jpg'))
    await page.locator('.foto-pratinjau img').wait_for()
    await page.get_by_role('button', name='Tinjau penerimaan').click()
    await page.get_by_role('heading', name='Tinjau penerimaan').wait_for()
    await page.route('**/rpc', lambda route: route.abort())
    await page.get_by_role('button', name='Konfirmasi penerimaan').click()
    await page.get_by_text('Koneksi terputus').wait_for(timeout=15000)
    await page.get_by_text('Penerimaan belum tercatat.').wait_for()
    await shot(page, 'sekolah_gagal_jaringan')
    catat('Jaringan putus: isian penerimaan tetap ada di layar tinjau')
    await page.unroute('**/rpc')
    await konfirmasi_dan_tunggu(page, 'Coba lagi', '', 'Penerimaan tercatat')
    catat('Coba lagi setelah jaringan pulih: B-0004 diterima')
    await page.get_by_role('button', name='Kembali ke Beranda').click()

    await page.get_by_role('link', name='Pindai QR batch').click()
    await page.fill('#kode-manual', 'B-0005')
    await page.get_by_role('button', name='Buka batch').click()
    await page.get_by_text('Batch ini bukan untuk sekolahmu').wait_for()
    await shot(page, 'sekolah_qr_salah')
    catat('Kode sekolah lain ditolak sebelum detail batch')
    await page.get_by_role('button', name='Pindai ulang').click()
    await page.fill('#kode-manual', 'b3')
    await shot(page, 'sekolah_pindai')
    await page.get_by_role('button', name='Buka batch').click()
    await page.get_by_role('button', name='Sajikan', exact=True).wait_for()
    catat('Kode manual b3 membuka B-0003')

    await page.get_by_role('button', name='Sajikan', exact=True).click()
    for cek in await page.get_by_role('checkbox').all():
        await cek.check()
    await page.get_by_role('button', name='Tinjau penyajian').click()
    rpc('evm_increaseTime', [2 * 3600]); rpc('evm_mine')
    await konfirmasi_dan_tunggu(page, 'Konfirmasi penyajian', '', 'Penyajian tidak tercatat')
    await shot(page, 'sekolah_ditolak_sistem')
    catat('Batas lewat saat konfirmasi: kontrak menolak penyajian')
    await page.get_by_role('button', name='Catat penolakan').click()
    await page.set_input_files('#foto-tolak', str(FOTO / 'tolak.jpg'))
    await page.get_by_role('button', name='Tinjau penolakan').click()
    await konfirmasi_dan_tunggu(page, 'Konfirmasi penolakan', '', 'Penolakan tercatat')
    catat('Dari penolakan sistem, B-0003 ditolak dan tercatat')
    await page.get_by_role('button', name='Kembali ke Beranda').click()

    await page.get_by_role('link', name='Riwayat').click()
    await page.locator('.tabel-riwayat tbody tr').first.wait_for()
    await shot(page, 'sekolah_riwayat')
    await page.get_by_role('link', name='Lapor').click()
    await page.select_option('#batch', 'B-0002')
    await page.fill('#ket', '3 siswa kelas 2 mual 30 menit setelah makan')
    await page.set_input_files('#foto-insiden', str(FOTO / 'insiden.jpg'))
    await page.get_by_role('button', name='Tinjau laporan').click()
    n0 = nonce('PIC-RI03-021')
    await page.route('**/rpc', putus_setelah_terkirim)
    await page.get_by_role('dialog').get_by_role('button', name='Kirim laporan', exact=True).click()
    await page.get_by_role('heading', name='Koneksi terputus').wait_for(timeout=15000)
    hanya_coba = await page.get_by_role('button', name='Kembali', exact=True).count() == 0
    await page.unroute('**/rpc')
    await page.get_by_role('button', name='Coba lagi').click()
    await page.get_by_role('heading', name='Laporan insiden tercatat').wait_for(timeout=20000)
    await page.get_by_text('tidak dikirim ulang').wait_for()
    catat('PIC melaporkan insiden B-0002: coba lagi setelah jawaban hilang tidak membuat laporan ganda', hanya_coba and nonce('PIC-RI03-021') == n0 + 1, f'tanpa tombol Kembali: {hanya_coba}')
    await page.get_by_role('button', name='Kembali ke Beranda').click()
    await page.get_by_role('link', name='Profil').click()
    await page.get_by_role('heading', name='Alat demo · jaringan lokal').wait_for()
    await shot(page, 'sekolah_profil')
    await ctx.close()


async def dapur_kurir(browser):
    ctx, page = await masuk(browser, 'SPPG-CB-007')
    await page.get_by_role('link', name='Daftarkan batch baru').wait_for()
    await page.wait_for_timeout(800)
    await shot(page, 'dapur_beranda')
    await page.get_by_role('link', name='Daftarkan batch baru').click()
    await page.select_option('#sekolah', label='SDN Rawa Indah 03')
    await page.fill('#menu', 'Nasi, ayam bakar, sayur bening, jeruk')
    await page.fill('#porsi', '110')
    await shot(page, 'dapur_batch_baru')
    await page.get_by_role('button', name='Tinjau batch').click()
    n0 = nonce('SPPG-CB-007')
    await page.route('**/rpc', putus_setelah_terkirim)
    await page.get_by_role('dialog').get_by_role('button', name='Daftarkan', exact=True).click()
    await page.get_by_role('heading', name='Koneksi terputus').wait_for(timeout=15000)
    await shot(page, 'dapur_belum_terkonfirmasi')
    await page.unroute('**/rpc')
    await page.get_by_role('button', name='Coba lagi').click()
    await page.get_by_role('heading', name='Batch B-0007 terdaftar').wait_for(timeout=20000)
    catat('Dapur mendaftarkan batch baru: B-0007 terdaftar, coba lagi tidak membuat batch ganda', nonce('SPPG-CB-007') == n0 + 1, f'nonce {n0} → {nonce("SPPG-CB-007")}')
    await page.get_by_role('button', name='Lihat label QR').click()
    await page.get_by_role('button', name='Catat selesai masak').wait_for()
    await page.locator('.label-qr img').wait_for()
    await shot(page, 'dapur_label_qr')
    await page.get_by_role('button', name='Catat selesai masak').click()
    await page.get_by_role('heading', name='Catat selesai masak?').wait_for()
    await page.get_by_role('button', name='Catat sekarang').click()
    await page.get_by_text('Foto ompreng wajib dilampirkan').wait_for()
    catat('Selesai masak tanpa foto ditahan di dialog (foto wajib)')
    await page.set_input_files('input[type=file]', str(FOTO / 'masak.jpg'))
    await page.locator('.foto-pratinjau img').wait_for()
    await shot(page, 'dapur_konfirmasi_masak')
    await konfirmasi_dan_tunggu(page, 'Catat sekarang', '', 'Selesai masak tercatat')
    await shot(page, 'dapur_masak_tercatat')
    catat('Dapur mencatat selesai masak B-0007: hitungan 4 jam dimulai')
    await page.get_by_role('button', name='Kembali ke batch').click()
    await page.locator('.foto-lapangan .chip.ok').wait_for(timeout=15000)
    await shot(page, 'dapur_foto_tercatat')
    catat('Foto ompreng B-0007 tampil di detail dengan lencana "Cocok dengan blockchain"')
    await ctx.close()

    ctx, page = await masuk(browser, 'KUR-MLC-012')
    await page.locator('a.item', has_text='B-0007').wait_for(timeout=15000)
    catat('Kurir hanya melihat satu batch baru (tidak ada B-0008)', await page.locator('a.item', has_text='B-0008').count() == 0)
    await shot(page, 'kurir_beranda')
    await page.locator('a.item', has_text='B-0007').click()
    await page.get_by_role('button', name='Ambil batch').click()
    await page.get_by_role('heading', name='Ambil batch B-0007?').wait_for()
    await shot(page, 'kurir_konfirmasi')
    await konfirmasi_dan_tunggu(page, 'Konfirmasi ambil', '', 'Batch diambil')
    catat('Kurir mengambil B-0007: serah terima ditandatangani kurir')
    await ctx.close()


async def terlambat(browser):
    """Penerimaan terlambat: B-0007 tiba setelah batas 4 jam. Penerimaan tetap dicatat, Sajikan terkunci, lalu ditolak."""
    rpc('evm_increaseTime', [4 * 3600 + 120]); rpc('evm_mine')
    ctx, page = await masuk(browser, 'PIC-RI03-021')
    await page.locator('a.item', has_text='B-0007').click()
    await page.get_by_text('Catat penerimaan dulu, lalu catat penolakan.').wait_for(timeout=15000)
    await shot(page, 'sekolah_detail_terlambat')
    await page.get_by_role('button', name='Terima batch').click()
    await page.get_by_role('button', name='Tinjau penerimaan').click()
    await konfirmasi_dan_tunggu(page, 'Konfirmasi penerimaan', '', 'Penerimaan tercatat')
    await page.get_by_role('heading', name='Batas 4 jam sudah lewat').wait_for()
    await shot(page, 'sekolah_terima_terlambat')
    catat('Penerimaan terlambat B-0007 tetap tercatat, dengan arahan mencatat penolakan')
    await page.get_by_role('button', name='Catat penolakan').click()
    await page.get_by_role('button', name='Catat penolakan').wait_for(timeout=15000)
    terkunci = await page.get_by_role('button', name='Sajikan', exact=True).is_disabled()
    await page.get_by_role('button', name='Catat penolakan').click()
    lewat_terpilih = await page.get_by_role('radio', name='Lewat batas 4 jam').is_checked()
    await page.set_input_files('#foto-tolak', str(FOTO / 'tolak.jpg'))
    await page.get_by_role('button', name='Tinjau penolakan').click()
    await konfirmasi_dan_tunggu(page, 'Konfirmasi penolakan', '', 'Penolakan tercatat')
    catat('Setelah diterima terlambat: Sajikan terkunci, alasan lewat batas terpilih, penolakan tercatat', terkunci and lewat_terpilih, f'terkunci {terkunci}, alasan {lewat_terpilih}')
    await ctx.close()


async def puskesmas(browser):
    ctx, page = await masuk(browser, 'PKM-CKG-002')
    await page.locator('a.item', has_text='B-0002').wait_for(timeout=15000)
    await shot(page, 'puskesmas_beranda')
    await page.locator('a.item', has_text='B-0002').first.click()
    await page.get_by_text('Laporan insiden (1)').wait_for(timeout=15000)
    await shot(page, 'puskesmas_detail')
    await page.get_by_role('link', name='Laporkan insiden').click()
    await page.fill('#ket', 'Sampel nasi diambil untuk uji laboratorium')
    await page.get_by_role('button', name='Tinjau laporan').click()
    await konfirmasi_dan_tunggu(page, 'Kirim laporan', '', 'Laporan insiden tercatat')
    catat('Petugas Puskesmas melaporkan insiden B-0002')
    await ctx.close()


async def admin(browser):
    ctx, page = await masuk(browser, 'ADM-BGN-001', DESK)
    await page.locator('table.tabel').wait_for(timeout=15000)
    await page.select_option('#jenis', '3')
    await page.fill('#nama-org', 'SDN Pulo Gebang 06')
    await shot(page, 'admin_organisasi')
    await page.get_by_role('button', name='Tinjau organisasi').click()
    await page.route('**/rpc', lambda route: route.abort())
    await page.get_by_role('dialog').get_by_role('button', name='Daftarkan', exact=True).click()
    await page.get_by_role('heading', name='Koneksi terputus').wait_for(timeout=15000)
    await page.get_by_text('Pencatatan belum tersimpan di blockchain.').wait_for()
    await page.unroute('**/rpc')
    await page.get_by_role('button', name='Coba lagi').click()
    await page.get_by_role('heading', name='Organisasi terdaftar').wait_for(timeout=20000)
    await page.get_by_text('dengan ID 7').wait_for()
    catat('Admin BGN mendaftarkan organisasi baru (ID 7) lewat Coba lagi setelah koneksi pulih')
    await page.get_by_role('button', name='Kembali ke daftar').click()
    await page.get_by_role('link', name='Petugas').click()
    await page.locator('table.tabel').wait_for(timeout=15000)
    akun = await page.locator('#akun option').nth(1).get_attribute('value')
    await page.select_option('#akun', akun)
    await page.select_option('#org', label='SDN Pulo Gebang 06 · Sekolah')
    await page.fill('#nama-p', 'Wulan')
    await page.get_by_role('button', name='Tinjau petugas').click()
    await konfirmasi_dan_tunggu(page, 'Daftarkan', '', 'Petugas terdaftar')
    catat('Admin BGN mendaftarkan petugas baru (Wulan, SDN Pulo Gebang 06)')
    await page.get_by_role('button', name='Kembali ke daftar').click()
    await page.locator('tr', has_text='Yusuf').get_by_role('button', name='Nonaktifkan').click()
    await page.get_by_role('dialog').wait_for()
    fokus = await page.evaluate('document.activeElement.textContent.trim()')
    catat('Dialog destruktif memfokuskan aksi aman lebih dulu', fokus == 'Batal', f'fokus: {fokus}')
    await konfirmasi_dan_tunggu(page, 'Nonaktifkan', '', 'Petugas dinonaktifkan')
    await page.get_by_role('button', name='Kembali ke daftar').click()
    await page.locator('tr', has_text='Wulan').wait_for()
    await page.set_viewport_size({'width': 1180, 'height': 1240})
    await shot(page, 'admin_petugas')
    catat('Admin BGN menonaktifkan petugas (Yusuf)')
    await page.set_viewport_size(PHONE['viewport'])
    await shot(page, 'admin_petugas_mobile')
    lebar = await page.evaluate('document.documentElement.scrollWidth')
    catat('Dashboard Admin responsif tanpa scroll horizontal', lebar <= PHONE['viewport']['width'], f'lebar dokumen {lebar}px')
    await page.get_by_role('link', name='Pantau').click()
    await page.get_by_role('heading', name='Status distribusi batch').wait_for(timeout=15000)
    catat('Navigasi Admin membuka dashboard pantau dari data blockchain')
    await ctx.close()
    # petugas nonaktif tidak bisa masuk
    ctx = await browser.new_context(**PHONE); page = await ctx.new_page()
    await page.goto(BASE + '/#/masuk')
    await page.fill('#pid', 'SPPG-PG-003'); await page.fill('#pw', 'mbgchain'); await page.click('button[type=submit]')
    await page.get_by_text('sudah dinonaktifkan').wait_for(timeout=10000)
    catat('Petugas nonaktif ditolak saat masuk (dibaca dari kontrak)')
    await ctx.close()


async def publik(browser):
    ctx = await browser.new_context(**PHONE); page = await ctx.new_page()
    await page.goto(BASE + '/#/masuk')
    await page.get_by_role('link', name='Verifikasi batch').click()
    await page.fill('#kode-manual', 'B-0002')
    await page.get_by_role('button', name='Buka batch').click()
    await page.get_by_role('heading', name='Bukti di blockchain').wait_for(timeout=20000)
    await shot(page, 'publik_verifikasi')
    await shot(page, 'publik_verifikasi_full', full=True)
    n = await page.locator('.card:has(h3:text("Bukti di blockchain")) li').count()
    catat('Verifikasi publik B-0002 tanpa login: riwayat + bukti transaksi tampil', n >= 6, f'{n} event')
    await page.locator('.foto-lapangan .chip.ok').first.wait_for(timeout=15000)
    cocok = await page.locator('.foto-lapangan .chip.ok').count()
    catat('Verifikasi publik: foto masak + insiden B-0002 cocok dengan hash di blockchain', cocok >= 2, f'{cocok} foto cocok')
    if BUKTI:
        # Simulasi admin database nakal: foto penolakan B-0001 diganti diam-diam di penyimpanan (bukan lewat aplikasi).
        indeks = json.loads((BUKTI / 'indeks.json').read_text())
        baris = next(x for x in indeks if x['batch'] == 1 and x['tahap'] == 'tolak')
        (BUKTI / baris['path']).write_bytes((FOTO / 'terima.jpg').read_bytes())
        await page.goto(BASE + '/#/verifikasi/B-0001')
        await page.locator('.foto-lapangan .chip.bad').wait_for(timeout=20000)
        await shot(page, 'publik_foto_diubah')
        catat('Foto yang diganti di database terdeteksi: lencana "Tidak cocok: foto diubah"')
    await page.goto(BASE + '/#/verifikasi/B-0999')
    await page.get_by_text('Batch tidak ditemukan').wait_for(timeout=15000)
    catat('Verifikasi kode yang tidak ada: pesan "Batch tidak ditemukan"')
    await page.route('**/rpc', lambda route: route.abort())
    await page.evaluate("location.hash = '#/verifikasi/B-0002'")
    await page.get_by_role('heading', name='Batch belum bisa dimuat').wait_for(timeout=15000)
    await page.unroute('**/rpc')
    await page.get_by_role('button', name='Coba lagi').click()
    await page.get_by_role('heading', name='Bukti di blockchain').wait_for(timeout=20000)
    catat('Verifikasi publik dapat dicoba lagi setelah koneksi pulih')
    await ctx.close()
    ctx = await browser.new_context(**DESK); page = await ctx.new_page()
    await page.goto(BASE + '/#/pantau')
    await page.locator('.stats').wait_for(timeout=15000)
    await page.wait_for_timeout(1500)
    await page.locator('.seg').get_by_role('button', name='Semua', exact=False).click()
    await shot(page, 'publik_pantau')
    catat('Pantau pengawas: ringkasan & daftar semua batch tampil')
    await page.locator('button[aria-label^="Lihat detail pencatatan"]').first.click()
    dialog = page.get_by_role('dialog')
    await dialog.get_by_role('heading', name='Bukti di blockchain').wait_for(timeout=15000)
    await shot(page, 'publik_pantau_detail')
    catat('Pantau pengawas: panel detail menampilkan riwayat & bukti transaksi')
    await page.keyboard.press('Shift+Tab')
    fokus_akhir = await page.evaluate('document.activeElement.textContent.trim()')
    await page.keyboard.press('Tab')
    fokus_awal = await page.evaluate('document.activeElement.getAttribute("aria-label")')
    catat('Panel detail menahan fokus keyboard di dalam dialog', 'verifikasi publik' in fokus_akhir.lower() and fokus_awal == 'Tutup detail')
    await dialog.get_by_role('button', name='Tutup detail').click()
    await page.set_viewport_size(PHONE['viewport'])
    await page.wait_for_timeout(100)
    await page.evaluate('window.scrollTo(0, 0)')
    await shot(page, 'publik_pantau_mobile')
    lebar = await page.evaluate('document.documentElement.scrollWidth')
    catat('Pantau pengawas responsif tanpa scroll horizontal', lebar <= PHONE['viewport']['width'], f'lebar dokumen {lebar}px')
    await ctx.close()


async def rencana_riwayat(browser):
    """Rencana batch dapur (rekap → rencana → batch) dan saringan riwayat. Dijalankan terakhir karena membuat B-0008."""
    ctx, page = await masuk(browser, 'SPPG-CB-007')
    menu = page.get_by_role('navigation', name='Menu utama')
    await menu.get_by_role('link', name='Rencana').click()
    await page.get_by_role('heading', name='Rekap per sekolah').wait_for(timeout=15000)
    sdn05 = page.locator('article.rekap', has_text='SDN Rawa Indah 05')
    catat('Rekap dapur: saran porsi SDN 05 mengikuti porsi yang disajikan (88 dari 90)', await sdn05.locator('.saran b').inner_text() == '88')

    n0 = nonce('SPPG-CB-007')
    await page.get_by_role('link', name='Susun rencana').click()
    await page.get_by_label('SDN Rawa Indah 03', exact=True).wait_for()
    await page.get_by_role('button', name='Simpan rencana').click()
    await page.get_by_text('Isi menu yang direncanakan.').wait_for()
    await page.fill('#r-menu', 'Nasi, ayam bakar madu, tumis sawi, pisang')
    await shot(page, 'dapur_rencana_susun', True)
    await page.get_by_role('button', name='Simpan rencana').click()
    await page.locator('article.rencana').first.wait_for()
    dua = await page.locator('article.rencana').count()
    await page.get_by_role('button', name='Ubah rencana SDN Rawa Indah 05').click()
    await page.get_by_role('dialog').get_by_label('Jumlah porsi').fill('95')
    await page.get_by_role('dialog').get_by_role('button', name='Simpan').click()
    await page.locator('article.rencana', has_text='95').wait_for()
    await page.reload()
    await page.locator('article.rencana', has_text='95').wait_for(timeout=15000)
    catat('Rencana untuk dua sekolah tersimpan, bisa diubah, dan tetap ada setelah dimuat ulang tanpa transaksi', dua == 2 and nonce('SPPG-CB-007') == n0, f'{dua} rencana')
    await shot(page, 'dapur_rencana', True)

    await page.get_by_role('link', name='Buat batch untuk SDN Rawa Indah 05').click()
    await page.get_by_text('Diisi dari rencana').wait_for()
    isi = [await page.input_value('#menu'), await page.input_value('#porsi')]
    await page.locator('#sekolah option:checked', has_text='SDN Rawa Indah 05').wait_for(state='attached')
    await page.get_by_role('button', name='Tinjau batch').click()
    await konfirmasi_dan_tunggu(page, 'Daftarkan', '', 'Batch B-0008 terdaftar')
    await page.get_by_role('button', name='Lihat label QR').click()
    await page.locator('.label-qr img').wait_for()
    await page.get_by_role('button', name='Kembali').click()
    await menu.get_by_role('link', name='Rencana').click()
    jadi = page.locator('article.rencana', has_text='Sudah jadi batch')
    await jadi.get_by_role('link', name='Lihat B-0008').wait_for(timeout=15000)
    catat('Batch dibuat dari rencana dengan isian yang sama, rencananya ditandai dan tidak bisa dibuat lagi',
          isi == ['Nasi, ayam bakar madu, tumis sawi, pisang', '95'] and await jadi.count() == 1 and await jadi.get_by_role('link', name='Buat batch').count() == 0 and nonce('SPPG-CB-007') == n0 + 1)

    await menu.get_by_role('link', name='Riwayat').click()
    await page.get_by_text('Menampilkan').wait_for(timeout=15000)
    await shot(page, 'dapur_riwayat')
    belum_kirim = await page.locator('.tabel-riwayat tbody tr', has_text='B-0008').count()
    await page.get_by_role('combobox', name='Sekolah').select_option(label='SDN Rawa Indah 05')
    await page.get_by_role('button', name='Disajikan').click()
    await page.get_by_text('Menampilkan 1 dari 1 batch').wait_for()
    await page.locator('.tabel-riwayat tbody tr .num-cell').first.click()
    await page.get_by_role('heading', name='Batch B-0005', exact=True).wait_for()
    await page.get_by_role('button', name='Kembali').click()
    await page.get_by_text('Menampilkan 1 dari 1 batch').wait_for(timeout=15000)
    catat('Riwayat dapur: saringan sekolah + status, dan tetap terpasang setelah kembali dari detail', belum_kirim == 0)
    await page.get_by_placeholder('Cari kode').fill('tidak ada')
    await page.get_by_role('heading', name='Batch tidak ditemukan').wait_for()
    await page.get_by_role('button', name='Hapus saringan').click()
    await expect(page.locator('.tabel-riwayat tbody tr')).not_to_have_count(1)
    catat('Riwayat dapur: pencarian kosong punya jalan keluar (Hapus saringan)')
    await ctx.close()


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        t0 = time.time()
        for f in (sekolah, dapur_kurir, terlambat, puskesmas, admin, publik, rencana_riwayat):
            try:
                await f(b)
            except Exception as e:  # noqa: BLE001
                catat(f'{f.__name__}: berhenti karena error', False, str(e).splitlines()[0][:200])
        await b.close()
    lulus = sum(1 for _, ok, _ in HASIL if ok)
    print(f'\n{lulus}/{len(HASIL)} langkah lulus dalam {time.time() - t0:.0f} detik')
    (OUT / 'hasil.json').write_text(json.dumps(HASIL, ensure_ascii=False, indent=1))
    if lulus != len(HASIL):
        raise SystemExit(1)

asyncio.run(main())
