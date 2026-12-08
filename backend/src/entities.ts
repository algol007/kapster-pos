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
