# Barber API (NestJS + PostgreSQL)

Backend untuk aplikasi kasir dan booking barbershop: login berbasis role, kasir, laporan harian + komisi kapster, dan booking online dengan pengecekan jadwal bentrok.

## Mulai cepat

```bash
docker compose up -d          # jalankan PostgreSQL
cp .env.example .env          # lalu ganti JWT_SECRET, OWNER_EMAIL, OWNER_PASSWORD
npm install
npm run start:dev             # http://localhost:3000
```

Jalankan perintah di atas dari direktori backend. NestJS memuat `.env.local` dan `.env`; jika keduanya berisi kunci yang sama, `.env.local` diprioritaskan. Variabel lingkungan proses tetap memiliki prioritas tertinggi. Jika sudah memiliki `.env.local`, tidak perlu menyalinnya ke `.env`.

Akun owner dibuat otomatis dari konfigurasi saat server pertama kali jalan. Skema database dikelola **migration** (lihat bagian Migration). Migration yang belum jalan dieksekusi otomatis saat server start.

> Database dev lama yang dulu dibuat dengan `synchronize` harus di-reset (`docker compose down -v`), karena migration awal membuat semua tabel dari nol.

## Role

| Role | Bisa apa |
|---|---|
| OWNER | Semua: kelola layanan, kapster, transaksi, laporan, booking |
| BARBER | Buat transaksi (otomatis atas nama dirinya), lihat dan ubah status booking miliknya |
| CUSTOMER | Daftar sendiri, booking, lihat dan batalkan booking miliknya |

## Endpoint

Kirim token di header `Authorization: Bearer <accessToken>`.

| Method | Path | Akses |
|---|---|---|
| POST | `/auth/register` | Publik (jadi CUSTOMER) |
| POST | `/auth/login` | Publik |
| GET | `/auth/me` | Login |
| POST | `/auth/change-password` | Login (`oldPassword`, `newPassword`) |
| GET | `/services` | Publik |
| POST, PATCH, DELETE | `/services`, `/services/:id` | OWNER (opsional `commissionPercent` untuk komisi khusus layanan) |
| GET | `/barbers` | Publik (tanpa komisi) |
| GET | `/barbers/manage` | OWNER |
| POST, PATCH, DELETE | `/barbers`, `/barbers/:id` | OWNER (isi `email` + `password` kalau kapster perlu login) |
| PATCH | `/barbers/:id/password` | OWNER (reset password kapster) |
| GET, PUT | `/barbers/:id/schedule` | OWNER (jam kerja per hari) |
| GET, POST, DELETE | `/time-off`, `/time-off/:id` | OWNER (libur atau cuti) |
| GET | `/bookings/availability?barberId&serviceId&date=YYYY-MM-DD` | Publik |
| POST | `/bookings` | CUSTOMER |
| GET | `/bookings/mine` | CUSTOMER |
| GET | `/bookings?date=` | OWNER, BARBER (barber hanya miliknya) |
| PATCH | `/bookings/:id/cancel` | CUSTOMER (min. 1 jam sebelum jadwal), OWNER |
| PATCH | `/bookings/:id/status` | OWNER, BARBER (`CONFIRMED`, `DONE`, `CANCELLED`, `NO_SHOW`) |
| POST | `/transactions` | OWNER, BARBER |
| GET | `/transactions?date=` | OWNER (termasuk yang sudah void) |
| POST | `/transactions/:id/void` | OWNER (body `{"reason"}`) |
| GET | `/reports/daily?date=` | OWNER |

## Contoh alur

```bash
# login owner
curl -s localhost:3000/auth/login -H 'content-type: application/json' \
  -d '{"email":"owner@example.com","password":"..."}'

# tambah layanan
curl -s localhost:3000/services -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"name":"Potong rambut","price":35000,"durationMin":30}'

# catat transaksi (harga diambil dari server, bukan dari client)
curl -s localhost:3000/transactions -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"barberId":"<id>","method":"QRIS","items":[{"serviceId":"<id>","qty":1}]}'
```

`method`: `CASH`, `QRIS`, `TRANSFER`. Kalau transaksi berasal dari booking, kirim juga `bookingId` supaya booking otomatis jadi `DONE`.

## Catatan penting

- **Zona waktu toko** diatur lewat `SHOP_TZ_OFFSET_MIN` (WIB 420, WITA 480, WIT 540). Ini menentukan batas "hari" di laporan dan jam buka booking (`SHOP_OPEN_HOUR`, `SHOP_CLOSE_HOUR`).
- **Booking bentrok** dicegah dengan mengunci baris kapster di dalam transaksi database, jadi dua pelanggan yang booking jam sama bersamaan tidak akan lolos dua-duanya.
- Satu toko saja (belum multi-tenant).

## Sebelum production

1. Jalankan migration di pipeline deploy (`npm run migration:run`), atau biarkan otomatis saat start.
2. Batasi CORS di `main.ts` ke domain frontend.
3. Tambah rate limiting di `/auth/*` (`@nestjs/throttler`).
4. Pakai `JWT_SECRET` acak yang panjang dan simpan di secret manager.
5. Tambah reminder booking lewat WhatsApp (mengurangi no-show), notifikasi, dan multi cabang.

## Migration

Skema tidak lagi dibuat oleh `synchronize`. Setelah mengubah entity di `src/entities.ts`:

```bash
npm run migration:generate -- src/migrations/NamaPerubahan   # membandingkan entity dengan database yang sedang tersambung
npm run migration:run                                         # menjalankan yang belum jalan
npm run migration:revert                                      # membatalkan satu migration terakhir
```

`migration:generate` membandingkan entity dengan database yang tersambung, jadi jalankan di database dev yang sudah up-to-date, lalu periksa file hasilnya sebelum di-commit.

## Komisi, void, dan jadwal

- **Komisi per layanan:** layanan boleh punya `commissionPercent` sendiri (misalnya pomade 10%). Kalau kosong, dipakai komisi default kapster. Komisi dihitung per baris transaksi dan disimpan, jadi mengubah persen di kemudian hari tidak mengubah laporan lama.
- **Void, bukan hapus:** transaksi tidak pernah dihapus. `POST /transactions/:id/void` menandainya (waktu, alasan, siapa), laporan harian mengabaikannya dan menampilkan jumlah dan nilai transaksi void di `voided`.
- **Jam kerja per kapster:** `PUT /barbers/:id/schedule` dengan `{"days":[{"weekday":1,"open":"10:00","close":"20:00"}]}` (0 = Minggu). Hari yang tidak ada di daftar dianggap libur. Daftar kosong (`{"days":[]}`) mengembalikan kapster ke jam default toko (`SHOP_OPEN_HOUR`, `SHOP_CLOSE_HOUR`). Slot dihitung dari jam buka kapster.
- **Libur dan cuti:** `POST /time-off` dengan `{"startDate","endDate","barberId?","reason?"}`. Tanpa `barberId` berarti seluruh toko tutup. Booking yang sudah ada tidak dibatalkan otomatis, respons menyertakan `affectedBookings` supaya owner bisa menghubungi pelanggan.

## Password

- Pengguna mengganti sendiri lewat `POST /auth/change-password`. Owner mengatur ulang password kapster lewat `PATCH /barbers/:id/password`.
- `OWNER_PASSWORD` di `.env` hanya dipakai saat akun owner pertama dibuat. Mengubahnya tidak mengganti password yang sudah ada. Kalau owner lupa password, jalankan di server:

```bash
NEW_PASSWORD='password-baru-min-8-karakter' npm run owner:reset -- owner@email.com
```

- Token JWT yang sudah terbit tetap berlaku sampai kedaluwarsa. Ganti `JWT_SECRET` kalau perlu memaksa semua orang login ulang.

## Tes

```bash
npm test          # build + unit test
E2E_OWNER_EMAIL=... E2E_OWNER_PASSWORD=... npm run test:e2e   # server harus sedang jalan; jangan diarahkan ke database production
```

## Keamanan

Jangan commit file `.env`, `.env.local`, atau secret apa pun. Semuanya sudah ada di `.gitignore`. Kalau pernah ter-commit, anggap bocor: ganti nilainya, bukan cuma menghapus file.
