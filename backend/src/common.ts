import { BadRequestException } from '@nestjs/common';

/** Rentang satu hari (waktu lokal toko) dalam UTC. offsetMin = menit dari UTC. */
export function dayRange(date: string | undefined, offsetMin: number) {
  const d = date ?? new Date(Date.now() + offsetMin * 60000).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d))) throw new BadRequestException('Format tanggal harus YYYY-MM-DD');
  const start = Date.parse(d + 'T00:00:00Z') - offsetMin * 60000;
  return { date: d, start: new Date(start), end: new Date(start + 86400000) };
}
