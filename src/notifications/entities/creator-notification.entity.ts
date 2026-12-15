import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type CreatorNotificationType =
  | 'campaign_opportunity'
  | 'campaign_accepted'
  | 'campaign_unaccepted'
  | 'payment_released'
  | 'payment_held_in_escrow'
  | 'payment_dispute_opened'
  | 'payment_dispute_resolved'
  | 'deliverable_revision_requested'
  | 'deliverable_approved';

@Entity('creator_notifications')
@Index(['creatorId', 'createdAt'])
export class CreatorNotification {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  creatorId: string;

  @Column({ type: 'varchar' })
  type: CreatorNotificationType;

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
