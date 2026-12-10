// Tes end-to-end terhadap server yang sedang jalan dan database dengan migration terbaru.
// Pakai: E2E_OWNER_EMAIL=... E2E_OWNER_PASSWORD=... [E2E_API=http://localhost:3000] [E2E_TZ=420] npm run test:e2e
// Data yang dibuat memakai nama acak, jadi aman dijalankan berulang (jangan diarahkan ke database production).
const API = process.env.E2E_API ?? 'http://localhost:3000';
const TZ = Number(process.env.E2E_TZ ?? 420); // harus sama dengan SHOP_TZ_OFFSET_MIN di server
const OWNER = { email: process.env.E2E_OWNER_EMAIL, password: process.env.E2E_OWNER_PASSWORD };
if (!OWNER.email || !OWNER.password) { console.error('Isi E2E_OWNER_EMAIL dan E2E_OWNER_PASSWORD'); process.exit(1); }

const j = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, d: await r.json().catch(() => null) };
};
let failed = 0;
const ok = (name, cond, extra) => { if (!cond) failed++; console.log(cond ? 'PASS' : 'FAIL', name, cond ? '' : JSON.stringify(extra)); };
const rid = Math.random().toString(36).slice(2, 8);
const dateOf = (n) => new Date(Date.now() + TZ * 60000 + n * 86400000).toISOString().slice(0, 10);
const hhmm = (iso) => { const d = new Date(Date.parse(iso) + TZ * 60000); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
const startOf = (date, h) => new Date(Date.parse(date + 'T00:00:00Z') - TZ * 60000 + h * 3600000).toISOString();
const avail = (barberId, serviceId, date) => j('GET', `/bookings/availability?barberId=${barberId}&serviceId=${serviceId}&date=${date}`);

// ---------- setup ----------
let r = await j('POST', '/auth/login', OWNER); ok('owner login', r.s === 201, r); const O = r.d.accessToken;
r = await j('POST', '/services', { name: 'Potong ' + rid, price: 35000, durationMin: 30 }, O); const svc = r.d.id; ok('service tanpa override komisi', r.s === 201 && r.d.commissionPercent == null, r);
r = await j('POST', '/services', { name: 'Pomade ' + rid, price: 20000, durationMin: 5, commissionPercent: 10 }, O); const pomade = r.d.id; ok('service dengan komisi khusus 10%', r.s === 201 && r.d.commissionPercent === 10, r);
r = await j('POST', '/barbers', { name: 'Budi ' + rid, commissionPercent: 40, email: `budi${rid}@example.com`, password: 'budi12345' }, O); const bar = r.d.id; ok('barber + akun login', r.s === 201, r);

// ---------- komisi per layanan ----------
const before = (await j('GET', '/reports/daily', null, O)).d;
r = await j('POST', '/transactions', { barberId: bar, method: 'CASH', items: [{ serviceId: svc, qty: 1 }, { serviceId: pomade, qty: 1 }] }, O);
ok('komisi: 35.000x40% + 20.000x10% = 16.000', r.s === 201 && r.d.total === 55000 && r.d.commission === 16000 && r.d.items.map((i) => i.commission).sort().join() === '14000,2000', r);
const tx = r.d.id;
let rep = (await j('GET', '/reports/daily', null, O)).d;
ok('laporan menghitung transaksi baru', rep.total - before.total === 55000 && rep.commission - before.commission === 16000, rep);

// ---------- void ----------
r = await j('POST', `/transactions/${tx}/void`, { reason: 'salah input' }, O); ok('void transaksi', r.s === 201 && r.d.voidedAt && r.d.voidReason === 'salah input', r);
rep = (await j('GET', '/reports/daily', null, O)).d;
ok('laporan tidak lagi menghitung transaksi void', rep.total === before.total && rep.commission === before.commission && rep.voided.count === before.voided.count + 1, rep);
r = await j('POST', `/transactions/${tx}/void`, { reason: 'dua kali' }, O); ok('void dua kali ditolak (400)', r.s === 400, r);
r = await j('POST', `/transactions/${tx}/void`, { reason: 'x' }, O); ok('alasan void terlalu pendek ditolak', r.s === 400, r);
r = await j('GET', '/transactions', null, O); ok('transaksi void tetap ada di riwayat (audit)', r.d.some((t) => t.id === tx && t.voidedAt), r.s);
r = await j('DELETE', `/transactions/${tx}`, null, O); ok('hapus permanen sudah tidak ada (404)', r.s === 404, r.s);
r = await j('POST', `/transactions/${tx}/void`, { reason: 'barber tidak boleh' }, (await j('POST', '/auth/login', { email: `budi${rid}@example.com`, password: 'budi12345' })).d.accessToken); ok('barber tidak boleh void (403)', r.s === 403, r);

// ---------- ganti dan reset password ----------
const email = `andi${rid}@example.com`;
r = await j('POST', '/auth/register', { email, password: 'andi12345', name: 'Andi' }); const C = r.d.accessToken;
r = await j('POST', '/auth/change-password', { oldPassword: 'salah-salah', newPassword: 'baru12345' }, C); ok('ganti password: password lama salah (400)', r.s === 400, r);
r = await j('POST', '/auth/change-password', { oldPassword: 'andi12345', newPassword: 'baru12345' }, C); ok('ganti password berhasil', r.s === 201, r);
ok('login password lama ditolak', (await j('POST', '/auth/login', { email, password: 'andi12345' })).s === 401);
ok('login password baru berhasil', (await j('POST', '/auth/login', { email, password: 'baru12345' })).s === 201);
r = await j('PATCH', `/barbers/${bar}/password`, { password: 'reset12345' }, O); ok('owner reset password kapster', r.s === 200, r);
ok('kapster login dengan password hasil reset', (await j('POST', '/auth/login', { email: `budi${rid}@example.com`, password: 'reset12345' })).s === 201);
r = await j('PATCH', `/barbers/${bar}/password`, { password: 'reset12345' }, C); ok('customer tidak boleh reset password (403)', r.s === 403, r);

// ---------- jadwal kerja per kapster ----------
const d1 = dateOf(1), d2 = dateOf(2), d3 = dateOf(5);
const wd = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
r = await avail(bar, svc, d1); ok('tanpa jadwal: pakai jam default toko', r.s === 200 && r.d.length > 0, r);
r = await j('PUT', `/barbers/${bar}/schedule`, { days: [{ weekday: wd(d2), open: '12:00', close: '15:00' }] }, O);
ok('set jadwal: hanya satu hari, 12:00-15:00', r.s === 200 && r.d.days.length === 1 && r.d.usesDefault === false, r);
r = await avail(bar, svc, d1); ok('hari yang tidak ada di jadwal = libur (tidak ada slot)', r.s === 200 && r.d.length === 0, r);
r = await avail(bar, svc, d2); const hours = r.d.map((s) => hhmm(s.startsAt));
ok('hari kerja: slot hanya di dalam 12:00-15:00 mulai 12:00', hours.length > 0 && hours[0] === '12:00' && hours.every((h) => h >= '12:00' && h <= '14:30'), hours);
r = await j('POST', '/bookings', { barberId: bar, serviceId: svc, startsAt: startOf(d1, 12) }, C); ok('booking di hari libur kapster ditolak (400)', r.s === 400 && /libur/i.test(r.d.message), r);
r = await j('POST', '/bookings', { barberId: bar, serviceId: svc, startsAt: startOf(d2, 9) }, C); ok('booking di luar jam kerja ditolak (400)', r.s === 400, r);
r = await j('PUT', `/barbers/${bar}/schedule`, { days: [{ weekday: 1, open: '15:00', close: '12:00' }] }, O); ok('jam tutup sebelum jam buka ditolak', r.s === 400, r);
r = await j('PUT', `/barbers/${bar}/schedule`, { days: [{ weekday: 1, open: '10:00', close: '12:00' }, { weekday: 1, open: '13:00', close: '15:00' }] }, O); ok('hari dobel ditolak', r.s === 400, r);

// ---------- libur / cuti ----------
r = await j('POST', '/bookings', { barberId: bar, serviceId: svc, startsAt: startOf(d2, 12) }, C); const bk = r.d.id; ok('booking di jam kerja berhasil', r.s === 201, r);
r = await j('POST', '/time-off', { barberId: bar, startDate: d2, endDate: d2, reason: 'cuti' }, O); const off = r.d.id;
ok('cuti dibuat, owner diberi tahu 1 booking terdampak', r.s === 201 && r.d.affectedBookings === 1, r);
r = await avail(bar, svc, d2); ok('saat cuti tidak ada slot', r.s === 200 && r.d.length === 0, r);
await j('PATCH', `/bookings/${bk}/cancel`, null, O);
r = await j('POST', '/bookings', { barberId: bar, serviceId: svc, startsAt: startOf(d2, 13) }, C); ok('booking saat cuti ditolak (400)', r.s === 400, r);
r = await j('POST', '/time-off', { barberId: bar, startDate: d2, endDate: d1 }, O); ok('tanggal selesai sebelum mulai ditolak', r.s === 400, r);
r = await j('DELETE', `/time-off/${off}`, null, O); ok('cuti dihapus', r.s === 200, r);
r = await avail(bar, svc, d2); ok('setelah cuti dihapus slot kembali ada', r.d.length > 0, r);
r = await j('PUT', `/barbers/${bar}/schedule`, { days: [] }, O); ok('daftar kosong = kembali ke jam default', r.d.usesDefault === true, r);
r = await j('POST', '/time-off', { startDate: d3, endDate: d3, reason: 'libur toko' }, O); const off2 = r.d.id;
r = await avail(bar, svc, d3); ok('libur seluruh toko menutup semua kapster', r.d.length === 0, r);
await j('DELETE', `/time-off/${off2}`, null, O);
r = await j('GET', '/time-off', null, C); ok('customer tidak boleh melihat daftar libur (403)', r.s === 403, r);

console.log(failed ? `\n${failed} tes GAGAL` : '\nSemua tes lolos');
process.exit(failed ? 1 : 0);
