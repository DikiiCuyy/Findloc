# Findloc

Findloc adalah direktori UMKM sekitar kampus yang mewajibkan pengguna masuk atau mendaftar sebelum membuka halaman utama. Aplikasi memiliki peta interaktif (pencarian lokasi dari GPS atau titik yang dipilih manual), katalog lokal, promosi, ulasan, pemesanan online, kasir POS, dan ruang admin/mitra. Proyek terdiri dari dua aplikasi yang dijalankan di terminal terpisah:

- `backend/`: REST API Node.js + Express + TypeScript.
- `frontend/`: React + TypeScript + Tailwind CSS + Vite, dengan GSAP dan Motion untuk animasi serta Lenis untuk scroll halus.
- `database/migrations/`: perubahan aditif untuk database MySQL Findloc yang sudah ada.

## Prasyarat

- Node.js 22 atau lebih baru dan npm.
- MySQL 8.x berjalan melalui Laragon; phpMyAdmin dapat digunakan untuk menjalankan migration.
- Database bernama `findloc` yang berisi tabel dasar dari `Findloc.sql`.

Dump awal juga menyebut database lama `geoloc`. Pilih database `findloc` yang sudah ada di phpMyAdmin sesuai tangkapan layar. Jangan impor ulang dump ke database yang sudah berisi 11 tabel karena ia membuat tabel dan memasukkan data contoh yang sama lagi.

## 1. Perbarui database

1. Buat backup database `findloc` melalui phpMyAdmin.
2. Jika belum pernah diterapkan, pilih database `findloc`, buka tab **Import**, lalu jalankan file [`database/migrations/001_sales_and_customer_contacts.sql`](./database/migrations/001_sales_and_customer_contacts.sql). Migration ini menambahkan `users.phone`, tabel `sales`, dan tabel `sale_items`; jalankan satu kali saja.
3. Jalankan [`database/migrations/002_expand_umkm_categories.sql`](./database/migrations/002_expand_umkm_categories.sql) untuk menambahkan kategori UMKM. Migration ini aman dijalankan ulang dan tidak menghapus kategori/data yang ada.
4. Jalankan [`database/migrations/003_premium_promotions.sql`](./database/migrations/003_premium_promotions.sql) satu kali untuk menambahkan masa aktif paket, kuota Epic, jenis promosi, dan gambar promosi.
5. Jalankan [`database/migrations/004_chat_conversations.sql`](./database/migrations/004_chat_conversations.sql) satu kali untuk menambahkan percakapan dan pesan chat pelanggan-pemilik.
6. Jalankan [`database/migrations/005_admin_homepage_promotions.sql`](./database/migrations/005_admin_homepage_promotions.sql) satu kali untuk menambahkan kontrol izin promosi tampil di halaman utama. Promosi yang sudah ada tetap diizinkan, sedangkan promosi baru tersembunyi sampai admin mengaktifkannya.
7. Jangan impor ulang dump awal ke database yang sudah berisi tabel dan data Findloc.

`sales` menyimpan kanal (`online`/`pos`), status pesanan, metode pembayaran tunai/QRIS, status pembayaran, dan total. `sale_items` menyimpan snapshot nama serta harga agar catatan transaksi tetap benar walau katalog berubah. Pelanggan memakai akun `users` ber-role `user`; QRIS dicatat manual, tanpa payment gateway.

## 2. Konfigurasi dan jalankan backend

Buka terminal pertama di `backend/`:

```powershell
cd C:\laragon\www\Findloc\backend
Copy-Item .env.example .env
npm install
```

Edit `.env` agar `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, dan `DB_NAME=findloc` sesuai MySQL Laragon. Ganti `JWT_SECRET` dengan secret acak minimal 32 karakter. Jangan memasukkan file `.env` ke Git.

Opsional, buat akun admin dan mitra demo (nilai sandi berasal dari environment):

```powershell
npm run seed:demo
```

Akun demo bawaan: `admin@findloc.test` dan `mitra@findloc.test`; sandinya `AdminFindloc!2026` dan `OwnerFindloc!2026` kecuali diganti di `.env`. Mitra demo belum memiliki usaha. Akun pelanggan dapat dibuat melalui halaman daftar di aplikasi.

QRIS ShopeePay Findloc ditampilkan langsung di panel pemilik usaha. Pembayaran paket premium dicatat manual: pemilik membayar sesuai harga paket, mengirim bukti gambar, lalu admin memeriksa dan menyetujui atau menolak. `PREMIUM_PAYMENT_INSTRUCTIONS` di `.env` backend bersifat opsional untuk menampilkan catatan tambahan; aplikasi tidak terhubung ke payment gateway.

Jalankan API:

```powershell
npm run dev
```

API berjalan pada `http://localhost:4000`; health check: `http://localhost:4000/api/health`.

## 3. Konfigurasi dan jalankan frontend

Buka terminal kedua di `frontend/`:

```powershell
cd C:\laragon\www\Findloc\frontend
Copy-Item .env.example .env
npm install
npm run dev
```

Buka alamat Vite yang ditampilkan (default `http://localhost:5173`). `VITE_API_URL` dapat diubah jika backend tidak berada di `http://localhost:4000/api`.

## Fitur aplikasi

- Login/pendaftaran wajib sebelum direktori, detail usaha, keranjang, dan ruang kerja dapat diakses.
- Direktori dengan pencarian nama/deskripsi/alamat, kategori, filter radius, daftar UMKM bertahap, serta peta Leaflet/OpenStreetMap dengan legenda kategori.
- Tombol “Lihat arah” membuka peta rute Findloc dengan pilihan kendaraan/jalan kaki, jalur, jarak, dan estimasi waktu. Titik awal dapat memakai GPS setelah diminta atau dipilih manual di peta; koordinat hanya dikirim saat tombol hitung rute ditekan ke layanan publik OSRM-compatible (`routing.openstreetmap.de`).
- Animasi halaman autentikasi memakai GSAP dan Motion; Lenis memberi scroll halus dan menghormati preferensi reduced motion sistem.
- Geolokasi browser bersifat opsional. Tanpa izin lokasi, direktori dan peta tetap dapat digunakan.
- Pendaftaran akun menyediakan pilihan peran pelanggan atau pemilik UMKM; profil usaha pemilik tetap menunggu verifikasi admin.
- Checkout pelanggan dan riwayat pesanan. Mitra dapat memperbarui status pesanan dan mencatat pembayaran manual.
- Chat internal pelanggan dan pemilik UMKM dimulai dari tombol “Hubungi usaha”; pembaruan pesan dilakukan otomatis, dan versi ini mendukung teks saja. Pesan hanya dapat dibaca oleh pelanggan terkait dan pemilik usaha.
- POS kasir untuk mitra, ringkasan penjualan, katalog produk dengan tambah/edit data dan foto, promosi, dan daftar pelanggan dari transaksi.
- Mitra dapat mengedit nama, kategori, deskripsi, kontak, jam operasional, rentang harga, serta lokasi usaha dari menu **Profil usaha**. Titik dapat dipilih di peta atau dengan menggeser pin; perubahan langsung tampil pada profil publik tanpa mengubah status verifikasi. Foto profil juga dapat diunggah, diganti, atau dihapus.
- Paket promosi premium per usaha: Epic 1 bulan (Rp20.000; satu posting tanpa gambar) dan Mythic 3 bulan (Rp50.000; beberapa jenis promosi dan unggah gambar). Masa aktif berjalan setelah admin menyetujui pembayaran; perpanjangan dimulai setelah paket yang sedang aktif berakhir.
- Jenis promosi meliputi diskon, bundling, beli X gratis Y, dan promo jam tertentu. Hak paket diperiksa API, sehingga tidak dapat dilewati dengan mengirim request langsung.
- Admin dapat melihat bukti bayar, meninjau pembayaran premium, mencatat alasan, serta memantau status dan masa aktif paket, selain mengelola akun, usaha, transaksi, katalog, dan promosi.
- Admin dapat mengizinkan atau menyembunyikan tiap promosi dari halaman utama melalui **Katalog & promo**. Dari promosi yang diizinkan dan sedang aktif, maksimal tiga teratas berdasarkan prioritas partner dan tanggal akhir ditampilkan.
- Mode gelap dan terang dapat diganti dari header; pilihan tema tersimpan di browser.
- Penggunaan koordinat `POINT SRID 4326`; API menerima longitude dan latitude dalam urutan tersebut.

## Pemeriksaan

Terminal backend:

```powershell
npm test
```

Terminal frontend:

```powershell
npm run build
```

## Catatan operasional

- Akun yang berasal dari dump PHP memakai hash bcrypt `$2y$`; API menormalkan prefix hash untuk pemeriksaan login. Bila sandi seed lama tidak diketahui, buat akun baru atau jalankan `npm run seed:demo`.
- Foto produk menerima JPG, PNG, atau WebP hingga 5 MB. File disimpan di `backend/uploads/catalog/`; sertakan folder ini dalam backup untuk mempertahankan foto.
- Foto profil usaha menerima JPG, PNG, atau WebP hingga 5 MB. File disimpan di `backend/uploads/businesses/`; sertakan folder ini dalam backup untuk mempertahankan foto.
- Bukti pembayaran premium menerima JPG, PNG, atau WebP hingga 5 MB dan disimpan privat di `backend/uploads/premium-payments/`; hanya admin yang dapat membukanya melalui dashboard. Gambar promosi Mythic disimpan di `backend/uploads/promotions/` dan ditampilkan pada katalog publik. Sertakan folder-folder tersebut dalam backup.
- QRIS pembayaran premium ada di `frontend/public/premium-qris.jpeg` dan ikut disajikan oleh frontend; ganti berkas itu hanya dengan QRIS resmi penerima yang benar.
- Peta menggunakan tile OpenStreetMap; penggunaan tile mengikuti kebijakan layanan OpenStreetMap. Perhitungan rute memakai layanan publik OSRM-compatible untuk profil kendaraan dan pejalan kaki. Saat pengguna meminta rute, koordinat awal dan tujuan dikirim ke layanan tersebut; lokasi awal tidak disimpan Findloc. Layanan publik dapat memiliki batas penggunaan dan sewaktu-waktu tidak tersedia.
- POS dan pemesanan online mencatat transaksi, tetapi tidak menjalankan settlement atau proses pembayaran digital otomatis.
