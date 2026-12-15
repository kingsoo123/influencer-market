import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type {
  DisputeOpenedBy,
  DisputeReason,
  DisputeResolution,
  DisputeStatus,
} from '../types/escrow.types';

@Entity('payment_disputes')
@Index(['paymentId'])
@Index(['status', 'createdAt'])
export class PaymentDispute {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  paymentId: string;

  @Column()
  campaignId: string;

  @Column()
  businessId: string;

  @Column()
  creatorId: string;

  @Column({ type: 'varchar' })
  openedBy: DisputeOpenedBy;

  @Column({ type: 'varchar' })
  reason: DisputeReason;

  @Column({ type: 'text' })
  description: string;

  @Column({ type: 'varchar', default: 'open' })
  status: DisputeStatus;

  @Column({ type: 'varchar', nullable: true })
  resolution: DisputeResolution | null;

  @Column({ type: 'text', nullable: true })
  adminNotes: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  resolvedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
