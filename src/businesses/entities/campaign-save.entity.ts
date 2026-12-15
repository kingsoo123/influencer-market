import {
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  Column,
} from 'typeorm';

@Entity('campaign_saves')
@Unique(['campaignId', 'creatorId'])
@Index(['creatorId', 'createdAt'])
export class CampaignSave {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  campaignId: string;

  @Column()
  creatorId: string;

  @CreateDateColumn()
  createdAt: Date;
}
