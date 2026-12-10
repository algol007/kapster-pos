# Frontend Kasir Barber

Frontend Next.js menggunakan Axios dan TanStack Query untuk mengakses API NestJS.

| Halaman | Fungsi |
|---|---|
| `/booking` | Booking dan riwayat pelanggan (`/` tetap tersedia) |
| `/login` | Masuk pelanggan, owner, atau kapster; pendaftaran pelanggan |
| `/dashboard` | Laporan dan pengaturan untuk owner |
| `/pos` | Kasir untuk owner dan kapster (`/kasir` tetap tersedia) |

Sesi pelanggan dan staf disimpan terpisah di browser. Jika pelanggan masuk saat membuat booking, pilihan jadwal dipulihkan dan ketersediaannya diperiksa kembali sebelum booking dilanjutkan.

## Menjalankan

Jalankan backend sesuai [panduan backend](../backend/README.md), lalu:

```bash
npm install
npm run dev -- -p 3001
```

Buka http://localhost:3001. Backend menggunakan port 3000 secara default; gunakan port berbeda untuk frontend.

Jika alamat backend berbeda, buat `.env.local` di folder frontend:

```env
NEXT_PUBLIC_API_URL=http://localhost:3000
```

Variabel `NEXT_PUBLIC_API_URL` tersedia di browser dan disertakan saat build. Jangan mengisinya dengan rahasia; untuk deployment, gunakan alamat backend yang dapat diakses dari browser pelanggan dan atur CORS di backend.

## Pengujian

Dengan Node.js 24:

```bash
node --test tests/api.test.mjs
npm run lint
npm run build
```
