import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Creator } from '../../creators/entities/creator.entity';

export type VirtualAccountStatus = 'pending' | 'active' | 'failed';

@Entity('creator_virtual_accounts')
export class CreatorVirtualAccount {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  creatorId: string;

  @OneToOne(() => Creator, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'creatorId' })
  creator: Creator;

  @Column({ unique: true })
  txRef: string;

  @Column({ type: 'varchar', nullable: true })
  flwRef: string | null;

  @Column({ type: 'varchar', nullable: true })
  orderRef: string | null;

  @Column({ type: 'varchar', nullable: true })
  accountNumber: string | null;

  @Column({ type: 'varchar', nullable: true })
  bankName: string | null;

  @Column({ type: 'varchar', default: 'pending' })
  status: VirtualAccountStatus;

  @Column({ type: 'varchar', default: 'NGN' })
  currency: string;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @Column({ type: 'text', nullable: true })
  errorMessage: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
