import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type MessageSenderType = 'business' | 'creator';

@Entity('campaign_messages')
@Index(['conversationId', 'createdAt'])
export class CampaignMessage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  conversationId: string;

  @Column({ type: 'varchar' })
  senderType: MessageSenderType;

  @Column()
  senderId: string;

  @Column({ type: 'text' })
  body: string;

  @CreateDateColumn()
  createdAt: Date;
}
