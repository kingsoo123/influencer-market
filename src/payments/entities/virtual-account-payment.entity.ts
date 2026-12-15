import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { EscrowStatus } from '../types/escrow.types';

@Entity('virtual_account_payments')
export class VirtualAccountPayment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  creatorId: string;

  @Column({ type: 'varchar', nullable: true })
  virtualAccountId: string | null;

  @Column({ type: 'bigint' })
  flutterwaveTransactionId: string;

  @Column()
  txRef: string;

  @Column({ type: 'varchar', nullable: true })
  flwRef: string | null;

  @Column({ type: 'decimal', precision: 14, scale: 2 })
  amount: string;

  @Column({ type: 'varchar', default: 'NGN' })
  currency: string;

  @Column()
  status: string;

  @Column({ type: 'varchar', default: 'held' })
  escrowStatus: EscrowStatus;

  @Column({ type: 'varchar', nullable: true })
  campaignId: string | null;

  @Column({ type: 'varchar', nullable: true })
  businessId: string | null;

  @Column({ type: 'varchar', nullable: true })
  interestId: string | null;

  @Column({ type: 'decimal', precision: 14, scale: 2, nullable: true })
  platformFee: string | null;

  @Column({ type: 'decimal', precision: 14, scale: 2, nullable: true })
  netAmount: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  approvedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  releasedAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  payerName: string | null;

  @Column({ type: 'varchar', nullable: true })
  payerBank: string | null;

  @Column({ type: 'varchar', nullable: true })
  payerAccount: string | null;

  @Column({ type: 'jsonb', default: {} })
  rawPayload: Record<string, unknown>;

  @CreateDateColumn()
  createdAt: Date;
}

