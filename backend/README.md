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

Akun owner dibuat otomatis dari konfigurasi saat server pertama kali jalan. Tabel dibuat otomatis (`synchronize`) selama `NODE_ENV` bukan `production`.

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
| GET | `/services` | Publik |
| POST, PATCH, DELETE | `/services`, `/services/:id` | OWNER |
| GET | `/barbers` | Publik (tanpa komisi) |
| GET | `/barbers/manage` | OWNER |
| POST, PATCH, DELETE | `/barbers`, `/barbers/:id` | OWNER (isi `email` + `password` kalau kapster perlu login) |
| GET | `/bookings/availability?barberId&serviceId&date=YYYY-MM-DD` | Publik |
| POST | `/bookings` | CUSTOMER |
| GET | `/bookings/mine` | CUSTOMER |
| GET | `/bookings?date=` | OWNER, BARBER (barber hanya miliknya) |
| PATCH | `/bookings/:id/cancel` | CUSTOMER (min. 1 jam sebelum jadwal), OWNER |
| PATCH | `/bookings/:id/status` | OWNER, BARBER (`CONFIRMED`, `DONE`, `CANCELLED`, `NO_SHOW`) |
| POST | `/transactions` | OWNER, BARBER |
| GET, DELETE | `/transactions?date=`, `/transactions/:id` | OWNER |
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

1. Ganti `synchronize` dengan migration TypeORM.
2. Batasi CORS di `main.ts` ke domain frontend.
3. Tambah rate limiting di `/auth/*` (`@nestjs/throttler`).
4. Pakai `JWT_SECRET` acak yang panjang dan simpan di secret manager.
5. Tambah reminder booking lewat WhatsApp (mengurangi no-show), notifikasi, dan multi cabang.
