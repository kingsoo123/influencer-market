import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type CampaignPaymentIntentStatus = 'pending' | 'matched' | 'cancelled';

@Entity('campaign_payment_intents')
@Index(['creatorId', 'status'])
@Index(['campaignId', 'interestId'])
export class CampaignPaymentIntent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  campaignId: string;

  @Column()
  businessId: string;

  @Column()
  interestId: string;

  @Column()
  creatorId: string;

  @Column({ unique: true })
  paymentReference: string;

  @Column({ type: 'decimal', precision: 14, scale: 2 })
  expectedAmount: string;

  @Column({ type: 'varchar', default: 'NGN' })
  transferCurrency: string;

  @Column({ type: 'varchar', nullable: true })
  budgetLabel: string | null;

  @Column({ type: 'varchar', default: 'pending' })
  status: CampaignPaymentIntentStatus;

  @Column({ type: 'varchar', nullable: true })
  paymentId: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  matchedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
