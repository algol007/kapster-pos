import { BadRequestException, Body, Controller, Delete, Get, Injectable, Module, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, Min, ValidateNested } from 'class-validator';
import { Between, In, Repository } from 'typeorm';
import { Auth, AuthUser, CurrentUser } from '../auth/guards';
import { dayRange } from '../common';
import { Barber, Booking, BookingStatus, Method, Role, Service, Transaction, TxItem } from '../entities';

class ItemDto {
  @IsUUID() serviceId: string;
  @IsInt() @Min(1) @Max(50) qty: number;
}
class TxDto {
  @IsOptional() @IsUUID() barberId?: string; // diabaikan kalau yang login kapster (otomatis dirinya)
  @IsOptional() @IsString() customerName?: string;
  @IsEnum(Method) method: Method;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => ItemDto) items: ItemDto[];
  @IsOptional() @IsUUID() bookingId?: string; // kalau transaksi berasal dari booking, otomatis ditandai selesai
}

@Injectable()
export class SalesService {
  private off: number;
  constructor(
    @InjectRepository(Transaction) private tx: Repository<Transaction>,
    @InjectRepository(Barber) private barbers: Repository<Barber>,
    @InjectRepository(Service) private services: Repository<Service>,
    @InjectRepository(Booking) private bookings: Repository<Booking>,
    cfg: ConfigService,
  ) {
    this.off = Number(cfg.get('SHOP_TZ_OFFSET_MIN') ?? 420);
  }

  async create(u: AuthUser, d: TxDto) {
    const barber =
      u.role === Role.BARBER ? await this.barbers.findOneBy({ userId: u.id }) : d.barberId ? await this.barbers.findOneBy({ id: d.barberId }) : null;
    if (!barber) throw new BadRequestException('Kapster tidak ditemukan');

    // Harga selalu diambil dari server, bukan dari client.
    const svcs = await this.services.findBy({ id: In(d.items.map((i) => i.serviceId)) });
    const items = d.items.map((i) => {
      const s = svcs.find((x) => x.id === i.serviceId);
      if (!s) throw new BadRequestException('Layanan tidak ditemukan');
      return Object.assign(new TxItem(), { name: s.name, price: s.price, qty: i.qty });
    });
    const total = items.reduce((a, i) => a + i.price * i.qty, 0);
    const saved = await this.tx.save(
      this.tx.create({
        barber, customerName: d.customerName ?? null, method: d.method, total, items,
        commission: Math.round((total * barber.commissionPercent) / 100),
      }),
    );
    if (d.bookingId) await this.bookings.update({ id: d.bookingId }, { status: BookingStatus.DONE });
    return saved;
  }

  list(date?: string) {
    const r = dayRange(date, this.off);
    return this.tx.find({ where: { createdAt: Between(r.start, r.end) }, order: { createdAt: 'DESC' } });
  }

  async daily(date?: string) {
    const list = await this.list(date);
    const total = list.reduce((a, t) => a + t.total, 0);
    const commission = list.reduce((a, t) => a + t.commission, 0);
    const byMethod: Record<string, number> = {};
    const byBarber = new Map<string, { barberId: string; name: string; count: number; total: number; commission: number }>();
    for (const t of list) {
      byMethod[t.method] = (byMethod[t.method] ?? 0) + t.total;
      const b = byBarber.get(t.barber.id) ?? { barberId: t.barber.id, name: t.barber.name, count: 0, total: 0, commission: 0 };
      b.count++; b.total += t.total; b.commission += t.commission;
      byBarber.set(t.barber.id, b);
    }
    return {
      date: dayRange(date, this.off).date,
      count: list.length, total, average: list.length ? Math.round(total / list.length) : 0,
      commission, afterCommission: total - commission,
      byMethod, byBarber: [...byBarber.values()],
    };
  }

  async remove(id: string) { await this.tx.delete({ id }); return { ok: true }; }
}

@Controller()
export class SalesController {
  constructor(private s: SalesService) {}
  @Auth(Role.OWNER, Role.BARBER) @Post('transactions') create(@CurrentUser() u: AuthUser, @Body() d: TxDto) { return this.s.create(u, d); }
  @Auth(Role.OWNER) @Get('transactions') list(@Query('date') date?: string) { return this.s.list(date); }
  @Auth(Role.OWNER) @Delete('transactions/:id') remove(@Param('id', ParseUUIDPipe) id: string) { return this.s.remove(id); }
  @Auth(Role.OWNER) @Get('reports/daily') daily(@Query('date') date?: string) { return this.s.daily(date); }
}

@Module({
  imports: [TypeOrmModule.forFeature([Transaction, TxItem, Barber, Service, Booking])],
  providers: [SalesService],
  controllers: [SalesController],
})
export class SalesModule {}
