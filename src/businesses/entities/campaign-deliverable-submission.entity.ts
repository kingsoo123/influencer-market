import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

export type DeliverableSubmissionStatus =
  | 'submitted'
  | 'revision_requested'
  | 'approved';

@Entity('campaign_deliverable_submissions')
@Unique(['interestId'])
@Index(['campaignId', 'creatorId'])
export class CampaignDeliverableSubmission {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  campaignId: string;

  @Column()
  interestId: string;

  @Column()
  creatorId: string;

  @Column()
  businessId: string;

  @Column({ type: 'varchar', default: 'submitted' })
  status: DeliverableSubmissionStatus;

  @Column({ type: 'text' })
  summary: string;

  @Column({ type: 'jsonb', default: [] })
  links: string[];

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'text', nullable: true })
  brandFeedback: string | null;

  @Column({ type: 'timestamptz' })
  submittedAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  reviewedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
