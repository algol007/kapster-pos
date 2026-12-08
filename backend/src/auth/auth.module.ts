import { Body, ConflictException, Controller, Get, Injectable, Module, OnModuleInit, Post, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule, PassportStrategy } from '@nestjs/passport';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Repository } from 'typeorm';
import { Role, User } from '../entities';
import { Auth, AuthUser, CurrentUser } from './guards';

export class RegisterDto {
  @IsEmail() email: string;
  @MinLength(8) password: string;
  @IsString() @MinLength(2) name: string;
  @IsOptional() @IsString() phone?: string;
}
class LoginDto {
  @IsEmail() email: string;
  @IsString() password: string;
}

@Injectable()
export class AuthService implements OnModuleInit {
  constructor(
    @InjectRepository(User) private users: Repository<User>,
    private jwt: JwtService,
    private cfg: ConfigService,
  ) {}

  /** Buat akun owner pertama dari .env kalau belum ada owner. */
  async onModuleInit() {
    const email = this.cfg.get<string>('OWNER_EMAIL');
    const password = this.cfg.get<string>('OWNER_PASSWORD');
    if (!email || !password || (await this.users.count({ where: { role: Role.OWNER } }))) return;
    await this.create({ email, password, name: 'Owner' }, Role.OWNER);
  }

  async create(d: RegisterDto, role: Role) {
    const email = d.email.toLowerCase();
    if (await this.users.findOne({ where: { email } })) throw new ConflictException('Email sudah terdaftar');
    return this.users.save(
      this.users.create({ email, name: d.name, phone: d.phone ?? null, role, passwordHash: await bcrypt.hash(d.password, 10) }),
    );
  }

  private token(u: User) {
    return {
      accessToken: this.jwt.sign({ sub: u.id, role: u.role }),
      user: { id: u.id, name: u.name, email: u.email, role: u.role },
    };
  }

  async register(d: RegisterDto) {
    return this.token(await this.create(d, Role.CUSTOMER)); // pendaftaran publik selalu CUSTOMER
  }

  async login(d: LoginDto) {
    const u = await this.users.createQueryBuilder('u').addSelect('u.passwordHash').where('u.email = :e', { e: d.email.toLowerCase() }).getOne();
    if (!u || !(await bcrypt.compare(d.password, u.passwordHash))) throw new UnauthorizedException('Email atau password salah');
    return this.token(u);
  }
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(cfg: ConfigService) {
    super({ jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(), secretOrKey: cfg.getOrThrow('JWT_SECRET') });
  }
  validate(p: { sub: string; role: Role }): AuthUser {
    return { id: p.sub, role: p.role };
  }
}

@Controller('auth')
export class AuthController {
  constructor(private s: AuthService, @InjectRepository(User) private users: Repository<User>) {}
  @Post('register') register(@Body() d: RegisterDto) { return this.s.register(d); }
  @Post('login') login(@Body() d: LoginDto) { return this.s.login(d); }
  @Auth() @Get('me') me(@CurrentUser() u: AuthUser) { return this.users.findOneByOrFail({ id: u.id }); }
}

@Module({
  imports: [
    TypeOrmModule.forFeature([User]),
    PassportModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (c: ConfigService) => ({
        secret: c.getOrThrow('JWT_SECRET'),
        signOptions: { expiresIn: c.get('JWT_EXPIRES_IN') || '7d' },
      }),
    }),
  ],
  providers: [AuthService, JwtStrategy],
  controllers: [AuthController],
  exports: [AuthService],
})
export class AuthModule {}
