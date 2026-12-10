import { Column, CreateDateColumn, Entity, Index, ManyToOne, OneToMany, PrimaryGeneratedColumn } from 'typeorm';

export enum Role { OWNER = 'OWNER', BARBER = 'BARBER', CUSTOMER = 'CUSTOMER' }
export enum Method { CASH = 'CASH', QRIS = 'QRIS', TRANSFER = 'TRANSFER' }
export enum BookingStatus { CONFIRMED = 'CONFIRMED', DONE = 'DONE', CANCELLED = 'CANCELLED', NO_SHOW = 'NO_SHOW' }

@Entity()
export class User {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index({ unique: true }) @Column() email: string;
  @Column({ select: false }) passwordHash: string; // tidak ikut ter-load kecuali diminta
  @Column() name: string;
  @Column({ type: 'varchar', nullable: true }) phone: string | null;
  @Column({ type: 'enum', enum: Role, default: Role.CUSTOMER }) role: Role;
  @CreateDateColumn() createdAt: Date;
}

@Entity()
export class Service {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() name: string;
  @Column('int') price: number;
  @Column('int', { default: 30 }) durationMin: number;
  /** Kalau diisi, menggantikan komisi default kapster untuk layanan ini (mis. pomade 10%). */
  @Column({ type: 'int', nullable: true }) commissionPercent: number | null;
  @Column({ default: true }) active: boolean;
}

@Entity()
export class Barber {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() name: string;
  @Column('int', { default: 40 }) commissionPercent: number;
  @Column({ default: true }) active: boolean;
  @Column({ type: 'uuid', nullable: true }) userId: string | null; // akun login kapster (opsional)
}

@Entity()
export class Transaction {
  @PrimaryGeneratedColumn('uuid') id: string;
  @ManyToOne(() => Barber, { eager: true }) barber: Barber;
  @Column({ type: 'varchar', nullable: true }) customerName: string | null;
  @Column({ type: 'enum', enum: Method }) method: Method;
  @Column('int') total: number;
  @Column('int') commission: number;
  /** Transaksi tidak pernah dihapus. Yang dibatalkan ditandai void supaya laporan tetap bisa diaudit. */
  @Column({ type: 'timestamptz', nullable: true }) voidedAt: Date | null;
  @Column({ type: 'varchar', nullable: true }) voidReason: string | null;
  @Column({ type: 'uuid', nullable: true }) voidedBy: string | null;
  @OneToMany(() => TxItem, (i) => i.transaction, { cascade: true, eager: true }) items: TxItem[];
  @Index() @CreateDateColumn() createdAt: Date;
}

@Entity()
export class TxItem {
  @PrimaryGeneratedColumn('uuid') id: string;
  @ManyToOne(() => Transaction, (t) => t.items, { onDelete: 'CASCADE' }) transaction: Transaction;
  @Column() name: string; // harga & nama disalin supaya laporan lama tidak berubah
  @Column('int') price: number;
  @Column('int') qty: number;
  @Column('int', { default: 0 }) commission: number; // komisi kapster untuk baris ini
}

@Entity()
export class Booking {
  @PrimaryGeneratedColumn('uuid') id: string;
  @ManyToOne(() => User, { eager: true }) customer: User;
  @ManyToOne(() => Barber, { eager: true }) barber: Barber;
  @ManyToOne(() => Service, { eager: true }) service: Service;
  @Index() @Column({ type: 'timestamptz' }) startsAt: Date;
  @Column({ type: 'timestamptz' }) endsAt: Date;
  @Column({ type: 'enum', enum: BookingStatus, default: BookingStatus.CONFIRMED }) status: BookingStatus;
  @Column({ type: 'varchar', nullable: true }) note: string | null;
  @CreateDateColumn() createdAt: Date;
}

/** Jam kerja kapster per hari dalam seminggu. Kapster tanpa baris sama sekali memakai jam default toko. */
@Entity()
@Index(['barber', 'weekday'], { unique: true })
export class BarberSchedule {
  @PrimaryGeneratedColumn('uuid') id: string;
  @ManyToOne(() => Barber, { onDelete: 'CASCADE', nullable: false }) barber: Barber;
  @Column('int') weekday: number; // 0 = Minggu ... 6 = Sabtu
  @Column('int') openMin: number; // menit sejak 00:00 waktu toko
  @Column('int') closeMin: number;
}

/** Libur atau cuti. Tanpa barber berarti seluruh toko tutup. */
@Entity()
export class TimeOff {
  @PrimaryGeneratedColumn('uuid') id: string;
  @ManyToOne(() => Barber, { onDelete: 'CASCADE', nullable: true }) barber: Barber | null;
  @Column({ type: 'date' }) startDate: string; // YYYY-MM-DD, inklusif
  @Column({ type: 'date' }) endDate: string;
  @Column({ type: 'varchar', nullable: true }) reason: string | null;
}

export const ENTITIES = [User, Service, Barber, Transaction, TxItem, Booking, BarberSchedule, TimeOff];
