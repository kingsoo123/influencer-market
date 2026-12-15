import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

export type CampaignInterestStatus = 'pending' | 'withdrawn' | 'accepted';

@Entity('campaign_interests')
@Unique(['campaignId', 'creatorId'])
@Index(['campaignId', 'createdAt'])
export class CampaignInterest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  campaignId: string;

  @Column()
  creatorId: string;

  @Column({ type: 'text', default: '' })
  proposal: string;

  @Column({ type: 'text', nullable: true })
  message: string | null;

  @Column({ type: 'varchar', default: 'pending' })
  status: CampaignInterestStatus;

  @CreateDateColumn()
  createdAt: Date;
}
