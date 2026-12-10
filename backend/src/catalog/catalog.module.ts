import { BadRequestException, Body, Controller, Delete, Get, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { PartialType } from '@nestjs/mapped-types';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { IsBoolean, IsEmail, IsInt, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';
import { Repository } from 'typeorm';
import { Auth } from '../auth/guards';
import { AuthModule, AuthService } from '../auth/auth.module';
import { Barber, Role, Service } from '../entities';

class ServiceDto {
  @IsString() @MinLength(2) name: string;
  @IsInt() @Min(0) price: number;
  @IsInt() @Min(5) @Max(480) durationMin: number;
  /** Komisi khusus layanan ini (0-100). Kosongkan (null) untuk memakai komisi default kapster. */
  @IsOptional() @IsInt() @Min(0) @Max(100) commissionPercent?: number | null;
}
class UpdateServiceDto extends PartialType(ServiceDto) {
  @IsOptional() @IsBoolean() active?: boolean;
}
class BarberDto {
  @IsString() @MinLength(2) name: string;
  @IsInt() @Min(0) @Max(100) commissionPercent: number;
  /** Isi email + password kalau kapster ini perlu login sendiri. */
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @MinLength(8) password?: string;
}
class PasswordDto {
  @MinLength(8) password: string;
}
class UpdateBarberDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsInt() @Min(0) @Max(100) commissionPercent?: number;
  @IsOptional() @IsBoolean() active?: boolean;
}

@Controller('services')
export class ServicesController {
  constructor(@InjectRepository(Service) private repo: Repository<Service>) {}
  @Get() list() { return this.repo.find({ where: { active: true }, order: { name: 'ASC' } }); }
  @Auth(Role.OWNER) @Post() create(@Body() d: ServiceDto) { return this.repo.save(this.repo.create(d)); }
  @Auth(Role.OWNER) @Patch(':id')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() d: UpdateServiceDto) {
    const s = await this.repo.findOneBy({ id });
    if (!s) throw new NotFoundException();
    return this.repo.save(Object.assign(s, d));
  }
  @Auth(Role.OWNER) @Delete(':id') // soft delete, supaya riwayat tidak rusak
  async remove(@Param('id', ParseUUIDPipe) id: string) { await this.repo.update({ id }, { active: false }); return { ok: true }; }
}

@Controller('barbers')
export class BarbersController {
  constructor(@InjectRepository(Barber) private repo: Repository<Barber>, private auth: AuthService) {}
  /** Publik: untuk halaman booking. Komisi tidak ditampilkan. */
  @Get() list() { return this.repo.find({ where: { active: true }, select: { id: true, name: true }, order: { name: 'ASC' } }); }
  @Auth(Role.OWNER) @Get('manage') manage() { return this.repo.find({ order: { name: 'ASC' } }); }
  @Auth(Role.OWNER) @Post()
  async create(@Body() d: BarberDto) {
    if (!!d.email !== !!d.password) throw new BadRequestException('Isi email dan password sekaligus, atau kosongkan keduanya');
    const user = d.email ? await this.auth.create({ email: d.email, password: d.password!, name: d.name }, Role.BARBER) : null;
    return this.repo.save(this.repo.create({ name: d.name, commissionPercent: d.commissionPercent, userId: user?.id ?? null }));
  }
  @Auth(Role.OWNER) @Patch(':id')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() d: UpdateBarberDto) {
    const b = await this.repo.findOneBy({ id });
    if (!b) throw new NotFoundException();
    return this.repo.save(Object.assign(b, d));
  }
  @Auth(Role.OWNER) @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string) { await this.repo.update({ id }, { active: false }); return { ok: true }; }
  /** Kapster lupa password: owner yang mengatur ulang. */
  @Auth(Role.OWNER) @Patch(':id/password')
  async resetPassword(@Param('id', ParseUUIDPipe) id: string, @Body() d: PasswordDto) {
    const b = await this.repo.findOneBy({ id });
    if (!b) throw new NotFoundException();
    if (!b.userId) throw new BadRequestException('Kapster ini belum punya akun login');
    await this.auth.setPassword(b.userId, d.password);
    return { ok: true };
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Service, Barber]), AuthModule],
  controllers: [ServicesController, BarbersController],
})
export class CatalogModule {}
