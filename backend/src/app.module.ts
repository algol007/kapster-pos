import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { BookingsModule } from './bookings/bookings.module';
import { CatalogModule } from './catalog/catalog.module';
import { join } from 'path';
import { ENTITIES } from './entities';
import { ScheduleModule } from './schedule/schedule.module';
import { SalesModule } from './sales/sales.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env.local', '.env'] }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (c: ConfigService) => ({
        type: 'postgres' as const,
        url: c.getOrThrow('DATABASE_URL'),
        entities: ENTITIES,
        // Skema dikelola migration (src/migrations). Migration yang belum jalan dieksekusi otomatis saat server start.
        synchronize: false,
        migrations: [join(__dirname, 'migrations', '*.js')],
        migrationsRun: true,
      }),
    }),
    AuthModule,
    CatalogModule,
    SalesModule,
    ScheduleModule,
    BookingsModule,
  ],
})
export class AppModule {}
