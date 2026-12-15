import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type BusinessRefundTransferStatus =
  | 'credited_to_va'
  | 'payout_initiated'
  | 'completed_to_payout_bank'
  | 'failed';

@Entity('business_refund_transfers')
export class BusinessRefundTransfer {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  businessId: string;

  @Column()
  disputeId: string;

  @Column()
  paymentId: string;

  @Column({ type: 'decimal', precision: 14, scale: 2 })
  amount: string;

  @Column({ type: 'varchar', default: 'NGN' })
  currency: string;

  @Column({ type: 'varchar', default: 'credited_to_va' })
  status: BusinessRefundTransferStatus;

  @Column({ type: 'varchar', nullable: true })
  payoutBankCode: string | null;

  @Column({ type: 'varchar', nullable: true })
  payoutBankName: string | null;

  @Column({ type: 'varchar', nullable: true })
  payoutAccountNumberLast4: string | null;

  @Column({ type: 'varchar', nullable: true })
  payoutAccountName: string | null;

  @Column({ type: 'text', nullable: true })
  failureReason: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  payoutInitiatedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  completedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
