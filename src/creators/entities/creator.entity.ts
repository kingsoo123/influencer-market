import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import {
  DEFAULT_PREFERENCES,
  DEFAULT_SOCIAL_ACCOUNTS,
} from '../types/creator-settings.types';

@Entity('creators')
export class Creator {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  firstName: string;

  @Column()
  lastName: string;

  @Column({ unique: true })
  email: string;

  @Column({ length: 2 })
  countryCode: string;

  @Column()
  phone: string;

  @Column()
  passwordHash: string;

  @Column({ default: false })
  verified: boolean;

  @Column({ type: 'varchar', nullable: true })
  handle: string | null;

  @Column({ type: 'varchar', nullable: true })
  profileImageUrl: string | null;

  @Column({ type: 'text', nullable: true })
  bio: string | null;

  @Column({ type: 'jsonb', default: [] })
  niches: string[];

  @Column({ type: 'jsonb', default: DEFAULT_SOCIAL_ACCOUNTS })
  socialAccounts: Record<
    string,
    {
      username: string;
      displayName?: string | null;
      profileUrl?: string | null;
      avatarUrl?: string | null;
      connected: boolean;
      connectedAt?: string | null;
      followersCount?: number | null;
      followingCount?: number | null;
      postsCount?: number | null;
      viewsCount?: number | null;
      statsUpdatedAt?: string | null;
      connectionType?: 'oauth' | 'manual';
    }
  >;

  @Column({ type: 'jsonb', default: {} })
  socialTokens: Record<
    string,
    {
      accessToken: string;
      refreshToken?: string | null;
      expiresAt?: string | null;
    }
  >;

  @Column({ type: 'jsonb', default: DEFAULT_PREFERENCES })
  preferences: {
    emailNotifications: boolean;
    campaignAlerts: boolean;
    messageAlerts: boolean;
    profilePublic: boolean;
    showEarnings: boolean;
  };

  @Column({ type: 'varchar', nullable: true })
  bvn: string | null;

  @Column({ type: 'varchar', nullable: true })
  flutterwaveCustomerId: string | null;

  @Column({ type: 'varchar', nullable: true })
  payoutBankCode: string | null;

  @Column({ type: 'varchar', nullable: true })
  payoutBankName: string | null;

  @Column({ type: 'varchar', nullable: true })
  payoutAccountNumber: string | null;

  @Column({ type: 'varchar', nullable: true })
  payoutAccountName: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  payoutBankVerifiedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
