import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { DataSource, EntityManager, Repository } from "typeorm";
import { Auth } from "../auth/guards";
import { dayRange, toMinutes, weekdayOf } from "../common";
import {
  Barber,
  BarberSchedule,
  Booking,
  BookingStatus,
  Role,
  TimeOff,
} from "../entities";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

class DayDto {
  @IsInt() @Min(0) @Max(6) weekday: number; // 0 = Minggu ... 6 = Sabtu
  @Matches(HHMM) open: string;
  @Matches(HHMM) close: string;
}
class ScheduleDto {
  /** Hari yang tidak ada di daftar dianggap libur. Daftar kosong berarti kembali ke jam default toko. */
  @IsArray()
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => DayDto)
  days: DayDto[];
}
class TimeOffDto {
  @IsOptional() @IsUUID() barberId?: string; // kosong = seluruh toko tutup
  @Matches(DATE) startDate: string;
  @Matches(DATE) endDate: string;
  @IsOptional() @IsString() @MaxLength(200) reason?: string;
}

@Injectable()
export class ScheduleService {
  private off: number;
  private defOpen: number;
  private defClose: number;
  constructor(
    @InjectRepository(BarberSchedule) private sched: Repository<BarberSchedule>,
    @InjectRepository(TimeOff) private timeOff: Repository<TimeOff>,
    @InjectRepository(Barber) private barbers: Repository<Barber>,
    @InjectRepository(Booking) private bookings: Repository<Booking>,
    private ds: DataSource,
    cfg: ConfigService,
  ) {
    this.off = Number(cfg.get("SHOP_TZ_OFFSET_MIN") ?? 420);
    this.defOpen = Number(cfg.get("SHOP_OPEN_HOUR") ?? 10) * 60;
    this.defClose = Number(cfg.get("SHOP_CLOSE_HOUR") ?? 21) * 60;
  }

  /** Jam kerja kapster pada tanggal (waktu toko) dalam menit sejak 00:00, atau null kalau libur. */
  async hoursFor(
    barberId: string,
    date: string,
    em: EntityManager = this.sched.manager,
  ) {
    const closed = await em
      .createQueryBuilder(TimeOff, "t")
      .where("t.startDate <= :date AND t.endDate >= :date", { date })
      .andWhere("(t.barberId IS NULL OR t.barberId = :barberId)", { barberId })
      .getCount();
    if (closed) return null;
    const rows = await em.find(BarberSchedule, {
      where: { barber: { id: barberId } },
    });
    if (!rows.length) return { open: this.defOpen, close: this.defClose };
    const r = rows.find((x) => x.weekday === weekdayOf(date));
    return r ? { open: r.openMin, close: r.closeMin } : null;
  }

  async getSchedule(barberId: string) {
    const rows = await this.sched.find({
      where: { barber: { id: barberId } },
      order: { weekday: "ASC" },
    });
    const hm = (m: number) =>
      `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    return {
      usesDefault: rows.length === 0,
      days: rows.map((r) => ({
        weekday: r.weekday,
        open: hm(r.openMin),
        close: hm(r.closeMin),
      })),
    };
  }

  async setSchedule(barberId: string, d: ScheduleDto) {
    if (!(await this.barbers.findOneBy({ id: barberId })))
      throw new NotFoundException("Kapster tidak ditemukan");
    if (new Set(d.days.map((x) => x.weekday)).size !== d.days.length)
      throw new BadRequestException("Hari tidak boleh dobel");
    for (const x of d.days)
      if (toMinutes(x.close) <= toMinutes(x.open))
        throw new BadRequestException("Jam tutup harus setelah jam buka");
    await this.ds.transaction(async (em) => {
      await em
        .createQueryBuilder()
        .delete()
        .from(BarberSchedule)
        .where("barberId = :barberId", { barberId })
        .execute();
      if (d.days.length) {
        await em.save(
          d.days.map((x) =>
            em.create(BarberSchedule, {
              barber: { id: barberId } as Barber,
              weekday: x.weekday,
              openMin: toMinutes(x.open),
              closeMin: toMinutes(x.close),
            }),
          ),
        );
      }
    });
    return this.getSchedule(barberId);
  }

  listTimeOff() {
    return this.timeOff.find({
      relations: { barber: true },
      order: { startDate: "DESC" },
    });
  }

  async addTimeOff(d: TimeOffDto) {
    const from = dayRange(d.startDate, this.off); // sekaligus memvalidasi tanggal
    const to = dayRange(d.endDate, this.off);
    if (d.endDate < d.startDate)
      throw new BadRequestException(
        "Tanggal selesai tidak boleh sebelum tanggal mulai",
      );
    let barber: Barber | null = null;
    if (d.barberId) {
      barber = await this.barbers.findOneBy({ id: d.barberId });
      if (!barber) throw new NotFoundException("Kapster tidak ditemukan");
    }
    const saved = await this.timeOff.save(
      this.timeOff.create({
        barber,
        startDate: d.startDate,
        endDate: d.endDate,
        reason: d.reason ?? null,
      }),
    );
    // Booking yang sudah ada tidak dibatalkan otomatis. Owner diberi tahu berapa yang terdampak supaya bisa menghubungi pelanggan.
    const qb = this.bookings
      .createQueryBuilder("b")
      .where("b.status = :s", { s: BookingStatus.CONFIRMED })
      .andWhere("b.startsAt < :end AND b.endsAt > :start", {
        start: from.start,
        end: to.end,
      });
    if (barber) qb.andWhere("b.barberId = :id", { id: barber.id });
    return { ...saved, affectedBookings: await qb.getCount() };
  }

  async removeTimeOff(id: string) {
    await this.timeOff.delete({ id });
    return { ok: true };
  }
}

@Controller()
export class ScheduleController {
  constructor(private s: ScheduleService) {}
  @Auth(Role.OWNER) @Get("barbers/:id/schedule") get(
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.s.getSchedule(id);
  }
  @Auth(Role.OWNER) @Put("barbers/:id/schedule") set(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() d: ScheduleDto,
  ) {
    return this.s.setSchedule(id, d);
  }
  @Auth(Role.OWNER) @Get("time-off") list() {
    return this.s.listTimeOff();
  }
  @Auth(Role.OWNER) @Post("time-off") add(@Body() d: TimeOffDto) {
    return this.s.addTimeOff(d);
  }
  @Auth(Role.OWNER) @Delete("time-off/:id") remove(
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.s.removeTimeOff(id);
  }
}

@Module({
  imports: [
    TypeOrmModule.forFeature([BarberSchedule, TimeOff, Barber, Booking]),
  ],
  providers: [ScheduleService],
  controllers: [ScheduleController],
  exports: [ScheduleService],
})
export class ScheduleModule {}
