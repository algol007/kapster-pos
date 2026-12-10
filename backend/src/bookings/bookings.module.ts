import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import {
  IsEnum,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from "class-validator";
import { Between, DataSource, EntityManager, Repository } from "typeorm";
import { Auth, AuthUser, CurrentUser } from "../auth/guards";
import { dayRange, localParts } from "../common";
import { ScheduleModule, ScheduleService } from "../schedule/schedule.module";
import {
  Barber,
  Booking,
  BookingStatus,
  Role,
  Service,
  User,
} from "../entities";

class AvailabilityQuery {
  @IsUUID() barberId: string;
  @IsUUID() serviceId: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date: string;
}
class CreateBookingDto {
  @IsUUID() barberId: string;
  @IsUUID() serviceId: string;
  @IsISO8601() startsAt: string;
  @IsOptional() @IsString() @MaxLength(200) note?: string;
}
class StatusDto {
  @IsEnum(BookingStatus) status: BookingStatus;
}

const STEP = 60; // slot tiap 60 menit
const MIN_CANCEL_NOTICE_MS = 60 * 60 * 1000; // pelanggan hanya bisa batal minimal 1 jam sebelumnya

@Injectable()
export class BookingsService {
  private off: number;
  constructor(
    @InjectRepository(Booking) private repo: Repository<Booking>,
    @InjectRepository(Barber) private barbers: Repository<Barber>,
    @InjectRepository(Service) private services: Repository<Service>,
    private ds: DataSource,
    private schedule: ScheduleService,
    cfg: ConfigService,
  ) {
    this.off = Number(cfg.get("SHOP_TZ_OFFSET_MIN") ?? 420);
  }

  private busy(em: EntityManager, barberId: string, from: Date, to: Date) {
    return em
      .createQueryBuilder(Booking, "b")
      .where("b.barberId = :barberId", { barberId })
      .andWhere("b.status != :c", { c: BookingStatus.CANCELLED })
      .andWhere("b.startsAt < :to AND b.endsAt > :from", { from, to })
      .getMany();
  }

  private async load(barberId: string, serviceId: string) {
    const [barber, service] = await Promise.all([
      this.barbers.findOneBy({ id: barberId, active: true }),
      this.services.findOneBy({ id: serviceId, active: true }),
    ]);
    if (!barber || !service)
      throw new NotFoundException("Kapster atau layanan tidak ditemukan");
    return { barber, service };
  }

  async availability(q: AvailabilityQuery) {
    const { barber, service } = await this.load(q.barberId, q.serviceId);
    const { start, end } = dayRange(q.date, this.off);
    // Jam kerja per kapster (atau default toko); null berarti kapster libur atau toko tutup.
    const hours = await this.schedule.hoursFor(barber.id, q.date);
    if (!hours) return [];
    const taken = await this.busy(this.repo.manager, barber.id, start, end);
    const slots: { startsAt: Date; endsAt: Date }[] = [];
    for (
      let m = hours.open;
      m + service.durationMin <= hours.close;
      m += STEP
    ) {
      const s = new Date(start.getTime() + m * 60000);
      const e = new Date(s.getTime() + service.durationMin * 60000);
      if (s <= new Date() || taken.some((b) => b.startsAt < e && b.endsAt > s))
        continue;
      slots.push({ startsAt: s, endsAt: e });
    }
    return slots;
  }

  async create(u: AuthUser, d: CreateBookingDto) {
    const { barber, service } = await this.load(d.barberId, d.serviceId);
    const s = new Date(d.startsAt);
    const e = new Date(s.getTime() + service.durationMin * 60000);
    if (s <= new Date())
      throw new BadRequestException("Waktu booking harus di masa depan");
    const at = localParts(s, this.off); // tanggal dan menit sejak 00:00 waktu toko
    const hours = await this.schedule.hoursFor(barber.id, at.date);
    if (!hours) throw new BadRequestException("Kapster libur pada tanggal ini");
    if (
      s.getTime() % 60000 !== 0 ||
      (at.minutes - hours.open) % STEP !== 0 ||
      at.minutes < hours.open ||
      at.minutes + service.durationMin > hours.close
    )
      throw new BadRequestException(
        `Di luar jam kerja kapster, atau bukan kelipatan ${STEP} menit dari jam buka`,
      );

    return this.ds.transaction(async (em) => {
      // Kunci baris kapster supaya dua booking bersamaan tidak bisa menembus pengecekan bentrok.
      await em.findOne(Barber, {
        where: { id: barber.id },
        lock: { mode: "pessimistic_write" },
      });
      if ((await this.busy(em, barber.id, s, e)).length)
        throw new ConflictException("Slot sudah terisi, pilih jam lain");
      const customer = await em.findOneByOrFail(User, { id: u.id });
      return em.save(
        em.create(Booking, {
          customer,
          barber,
          service,
          startsAt: s,
          endsAt: e,
          status: BookingStatus.CONFIRMED,
          note: d.note ?? null,
        }),
      );
    });
  }

  mine(u: AuthUser) {
    return this.repo.find({
      where: { customer: { id: u.id } },
      order: { startsAt: "DESC" },
    });
  }

  async list(u: AuthUser, date?: string) {
    const r = dayRange(date, this.off);
    const own =
      u.role === Role.BARBER
        ? await this.barbers.findOneBy({ userId: u.id })
        : null;
    if (u.role === Role.BARBER && !own) return [];
    return this.repo.find({
      where: {
        startsAt: Between(r.start, r.end),
        ...(own ? { barber: { id: own.id } } : {}),
      },
      order: { startsAt: "ASC" },
    });
  }

  private async get(id: string) {
    const b = await this.repo.findOneBy({ id });
    if (!b) throw new NotFoundException();
    return b;
  }

  async cancel(u: AuthUser, id: string) {
    const b = await this.get(id);
    if (u.role === Role.CUSTOMER) {
      if (b.customer.id !== u.id) throw new ForbiddenException();
      if (b.startsAt.getTime() - Date.now() < MIN_CANCEL_NOTICE_MS)
        throw new BadRequestException(
          "Pembatalan minimal 1 jam sebelum jadwal",
        );
    }
    if (b.status !== BookingStatus.CONFIRMED)
      throw new BadRequestException("Booking ini sudah tidak aktif");
    b.status = BookingStatus.CANCELLED;
    return this.repo.save(b);
  }

  async setStatus(u: AuthUser, id: string, status: BookingStatus) {
    const b = await this.get(id);
    if (u.role === Role.BARBER) {
      const own = await this.barbers.findOneBy({ userId: u.id });
      if (!own || own.id !== b.barber.id) throw new ForbiddenException();
    }
    b.status = status;
    return this.repo.save(b);
  }
}

@Controller("bookings")
export class BookingsController {
  constructor(private s: BookingsService) {}
  /** Publik: daftar jam kosong untuk satu kapster, layanan, dan tanggal. */
  @Get("availability") availability(@Query() q: AvailabilityQuery) {
    return this.s.availability(q);
  }
  @Auth(Role.CUSTOMER) @Post() create(
    @CurrentUser() u: AuthUser,
    @Body() d: CreateBookingDto,
  ) {
    return this.s.create(u, d);
  }
  @Auth(Role.CUSTOMER) @Get("mine") mine(@CurrentUser() u: AuthUser) {
    return this.s.mine(u);
  }
  @Auth(Role.OWNER, Role.BARBER) @Get() list(
    @CurrentUser() u: AuthUser,
    @Query("date") date?: string,
  ) {
    return this.s.list(u, date);
  }
  @Auth(Role.CUSTOMER, Role.OWNER) @Patch(":id/cancel") cancel(
    @CurrentUser() u: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.s.cancel(u, id);
  }
  @Auth(Role.OWNER, Role.BARBER)
  @Patch(":id/status")
  setStatus(
    @CurrentUser() u: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() d: StatusDto,
  ) {
    return this.s.setStatus(u, id, d.status);
  }
}

@Module({
  imports: [
    TypeOrmModule.forFeature([Booking, Barber, Service, User]),
    ScheduleModule,
  ],
  providers: [BookingsService],
  controllers: [BookingsController],
})
export class BookingsModule {}
