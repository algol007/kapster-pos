import { BadRequestException } from '@nestjs/common';

/** Rentang satu hari (waktu lokal toko) dalam UTC. offsetMin = menit dari UTC. */
export function dayRange(date: string | undefined, offsetMin: number) {
  const d = date ?? new Date(Date.now() + offsetMin * 60000).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d))) throw new BadRequestException('Format tanggal harus YYYY-MM-DD');
  const start = Date.parse(d + 'T00:00:00Z') - offsetMin * 60000;
  return { date: d, start: new Date(start), end: new Date(start + 86400000) };
}

/** Komisi dari sebuah nominal, dibulatkan ke rupiah terdekat. */
export function commissionOf(amount: number, percent: number) {
  return Math.round((amount * percent) / 100);
}

/** Tanggal, menit sejak 00:00, dan hari dalam minggu (0 = Minggu) di waktu toko untuk sebuah momen UTC. */
export function localParts(d: Date, offsetMin: number) {
  const l = new Date(d.getTime() + offsetMin * 60000);
  return { date: l.toISOString().slice(0, 10), minutes: l.getUTCHours() * 60 + l.getUTCMinutes(), weekday: l.getUTCDay() };
}

export function weekdayOf(date: string) {
  return new Date(date + 'T00:00:00Z').getUTCDay();
}

/** "10:30" menjadi 630. */
export function toMinutes(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}
