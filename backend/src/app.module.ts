import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { BookingsModule } from './bookings/bookings.module';
import { CatalogModule } from './catalog/catalog.module';
import { Barber, Booking, Service, Transaction, TxItem, User } from './entities';
import { SalesModule } from './sales/sales.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env.local', '.env'] }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (c: ConfigService) => ({
        type: 'postgres' as const,
        url: c.getOrThrow('DATABASE_URL'),
        entities: [User, Service, Barber, Transaction, TxItem, Booking],
        // synchronize hanya untuk development. Pakai migration di production.
        synchronize: c.get('NODE_ENV') !== 'production',
      }),
    }),
    AuthModule,
    CatalogModule,
    SalesModule,
    BookingsModule,
  ],
})
export class AppModule {}
