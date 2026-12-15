import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type {
  CampaignObjective,
  CampaignPlatform,
  CampaignStatus,
} from '../types/campaign.types';
import { Business } from './business.entity';

@Entity('campaigns')
export class Campaign {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  businessId: string;

  @ManyToOne(() => Business, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'businessId' })
  business: Business;

  @Column()
  title: string;

  @Column({ type: 'varchar' })
  objective: CampaignObjective;

  @Column({ type: 'text' })
  brief: string;

  @Column({ type: 'int' })
  budget: number;

  @Column({ default: 'USD' })
  currency: string;

  @Column({ type: 'jsonb', default: [] })
  platforms: CampaignPlatform[];

  @Column({ type: 'jsonb', default: [] })
  niches: string[];

  @Column({ type: 'text', nullable: true })
  deliverables: string | null;

  @Column({ type: 'date', nullable: true })
  startDate: string | null;

  @Column({ type: 'date', nullable: true })
  endDate: string | null;

  @Column({ type: 'varchar', default: 'active' })
  status: CampaignStatus;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
