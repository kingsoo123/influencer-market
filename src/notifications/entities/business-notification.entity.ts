import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type BusinessNotificationType =
  | 'campaign_interest'
  | 'conversation_message'
  | 'payment_received'
  | 'payment_dispute_resolved'
  | 'deliverable_submitted'
  | 'dispute_refund_credited'
  | 'dispute_refund_wired';

@Entity('business_notifications')
@Index(['businessId', 'createdAt'])
export class BusinessNotification {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  businessId: string;

  @Column({ type: 'varchar' })
  type: BusinessNotificationType;

  @Column()
  title: string;

  @Column({ type: 'text' })
  message: string;

  @Column({ type: 'jsonb', default: {} })
  data: Record<string, unknown>;

  @Column({ default: false })
  read: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
