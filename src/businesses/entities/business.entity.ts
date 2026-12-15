import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { BusinessAdditionalContact } from './business-additional-contact.type';

@Entity('businesses')
export class Business {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  companyName: string;

  @Column()
  contactFirstName: string;

  @Column()
  contactLastName: string;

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

  @Column({ type: 'jsonb', default: [] })
  additionalContacts: BusinessAdditionalContact[];

  @Column({ type: 'varchar', nullable: true })
  refundBankCode: string | null;

  @Column({ type: 'varchar', nullable: true })
  refundBankName: string | null;

  @Column({ type: 'varchar', nullable: true })
  refundAccountNumber: string | null;

  @Column({ type: 'varchar', nullable: true })
  refundAccountName: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  refundBankVerifiedAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  bvn: string | null;

  @Column({ type: 'varchar', nullable: true })
  bvnLegalFirstName: string | null;

  @Column({ type: 'varchar', nullable: true })
  bvnLegalMiddleName: string | null;

  @Column({ type: 'varchar', nullable: true })
  bvnLegalLastName: string | null;

  @Column({ type: 'varchar', nullable: true })
  bvnMatchedContactId: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  bvnVerifiedAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  flutterwaveCustomerId: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
