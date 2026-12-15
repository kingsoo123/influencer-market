import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

@Entity('campaign_conversations')
@Unique(['campaignId', 'creatorId'])
@Index(['businessId', 'updatedAt'])
@Index(['creatorId', 'updatedAt'])
export class CampaignConversation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  campaignId: string;

  @Column()
  businessId: string;

  @Column()
  creatorId: string;

  @Column()
  interestId: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
