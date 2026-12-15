import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { Repository } from 'typeorm';
import { FlutterwaveService } from '../payments/flutterwave.service';
import {
  BusinessRefundTransferView,
  VirtualAccountView,
  VirtualAccountsService,
} from '../payments/virtual-accounts.service';
import {
  PayoutBankView,
  ResolvedPayoutBankPreview,
} from '../payments/payout-bank.service';
import { UpdateBusinessSettingsDto } from './dto/update-business-settings.dto';
import { BusinessAdditionalContact } from './entities/business-additional-contact.type';
import { Business } from './entities/business.entity';
import {
  BvnContactCandidate,
  formatBvnHolderName,
  matchBvnNameToContacts,
} from './utils/bvn-name-matching.util';

export type BusinessBvnVerificationView = {
  status: 'none' | 'pending' | 'verified_matched' | 'verified_unmatched';
  hasBvnOnFile: boolean;
  bvnLast4: string | null;
  bvnHolderName: string | null;
  matchedContactId: string | null;
  matchedContactLabel: string | null;
  verifiedAt: string | null;
};

export type BusinessSettingsView = {
  id: string;
  companyName: string;
  contactFirstName: string;
  contactLastName: string;
  email: string;
  countryCode: string;
  phone: string;
  verified: boolean;
  additionalContacts: BusinessAdditionalContact[];
  refundBank: PayoutBankView | null;
  virtualAccount: VirtualAccountView;
  refundTransfers: BusinessRefundTransferView[];
  bvnVerification: BusinessBvnVerificationView;
};

@Injectable()
export class BusinessSettingsService {
  constructor(
    @InjectRepository(Business)
    private readonly businessesRepository: Repository<Business>,
    private readonly flutterwaveService: FlutterwaveService,
    private readonly virtualAccountsService: VirtualAccountsService,
  ) {}

  async getSettings(business: Business): Promise<BusinessSettingsView> {
    const fresh = await this.businessesRepository.findOne({
      where: { id: business.id },
    });

    if (!fresh) {
      throw new BadRequestException('Business account not found');
    }

    const synced = await this.reconcileAndPersistVerification(fresh);
    return this.toSettingsView(synced);
  }

  async updateSettings(
    business: Business,
    dto: UpdateBusinessSettingsDto,
  ): Promise<BusinessSettingsView> {
    if (dto.companyName !== undefined) {
      business.companyName = dto.companyName.trim();
    }

    if (dto.contactFirstName !== undefined) {
      business.contactFirstName = dto.contactFirstName.trim();
    }

    if (dto.contactLastName !== undefined) {
      business.contactLastName = dto.contactLastName.trim();
    }

    if (dto.phone !== undefined) {
      business.phone = dto.phone.replace(/\s/g, '');
    }

    if (dto.additionalContacts !== undefined) {
      business.additionalContacts = this.normalizeContacts(dto.additionalContacts);
    }

    await this.applyVerificationReconciliation(business);
    const saved = await this.businessesRepository.save(business);
    return this.toSettingsView(saved);
  }

  async refreshVerificationState(businessId: string): Promise<Business> {
    const business = await this.businessesRepository.findOne({
      where: { id: businessId },
    });

    if (!business) {
      throw new BadRequestException('Business account not found');
    }

    return this.reconcileAndPersistVerification(business);
  }

  async listRefundBanks(country = 'NG') {
    this.assertFlutterwaveConfigured();

    const banks = await this.flutterwaveService.listBanks(country);
    const uniqueByCode = new Map<string, (typeof banks)[number]>();

    for (const bank of banks) {
      if (!uniqueByCode.has(bank.code)) {
        uniqueByCode.set(bank.code, bank);
      }
    }

    return [...uniqueByCode.values()].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }

  async resolveRefundBank(
    bankCode: string,
    accountNumber: string,
    country = 'NG',
  ): Promise<ResolvedPayoutBankPreview> {
    this.assertFlutterwaveConfigured();

    const banks = await this.flutterwaveService.listBanks(country);
    const bank = banks.find((item) => item.code === bankCode);
    if (!bank) {
      throw new BadRequestException('Select a valid bank from the list.');
    }

    const normalizedAccountNumber = accountNumber.replace(/\D/g, '');
    const resolved = await this.flutterwaveService.resolveBankAccount(
      bankCode,
      normalizedAccountNumber,
      country === 'NG' ? 'NGN' : 'NGN',
    );

    return {
      bankCode: resolved.bankCode,
      bankName: bank.name,
      accountNumber: resolved.accountNumber,
      accountName: resolved.accountName,
    };
  }

  async saveRefundBank(
    business: Business,
    bankCode: string,
    accountNumber: string,
    country = 'NG',
  ): Promise<PayoutBankView> {
    const preview = await this.resolveRefundBank(
      bankCode,
      accountNumber,
      country,
    );

    business.refundBankCode = preview.bankCode;
    business.refundBankName = preview.bankName;
    business.refundAccountNumber = preview.accountNumber;
    business.refundAccountName = preview.accountName;
    business.refundBankVerifiedAt = new Date();

    await this.applyVerificationReconciliation(business);
    const saved = await this.businessesRepository.save(business);
    const view = this.toRefundBankView(saved);

    if (!view) {
      throw new BadRequestException('Unable to save refund bank details.');
    }

    return view;
  }

  async clearRefundBank(business: Business): Promise<void> {
    business.refundBankCode = null;
    business.refundBankName = null;
    business.refundAccountNumber = null;
    business.refundAccountName = null;
    business.refundBankVerifiedAt = null;
    await this.applyVerificationReconciliation(business);
    await this.businessesRepository.save(business);
  }

  private async toSettingsView(business: Business): Promise<BusinessSettingsView> {
    const [virtualAccount, refundTransfers] = await Promise.all([
      this.virtualAccountsService.getForBusiness(business),
      this.virtualAccountsService.listRefundTransfersForBusiness(business.id),
    ]);

    return {
      id: business.id,
      companyName: business.companyName,
      contactFirstName: business.contactFirstName,
      contactLastName: business.contactLastName,
      email: business.email,
      countryCode: business.countryCode,
      phone: business.phone,
      verified: business.verified,
      additionalContacts: business.additionalContacts ?? [],
      refundBank: this.toRefundBankView(business),
      virtualAccount,
      refundTransfers,
      bvnVerification: this.toBvnVerificationView(business, virtualAccount),
    };
  }

  private toBvnVerificationView(
    business: Business,
    virtualAccount: VirtualAccountView,
  ): BusinessBvnVerificationView {
    const normalizedBvn = (business.bvn ?? '').replace(/\D/g, '');
    const hasBvnOnFile = /^[1-9]\d{10}$/.test(normalizedBvn);

    let status: BusinessBvnVerificationView['status'] = 'none';
    if (virtualAccount.status === 'pending' || virtualAccount.status === 'failed') {
      status = 'pending';
    } else if (business.bvnVerifiedAt && business.bvnMatchedContactId) {
      status = 'verified_matched';
    } else if (business.bvnVerifiedAt) {
      status = 'verified_unmatched';
    }

    return {
      status,
      hasBvnOnFile,
      bvnLast4: hasBvnOnFile ? normalizedBvn.slice(-4) : null,
      bvnHolderName: this.getBvnHolderName(business),
      matchedContactId: business.bvnMatchedContactId,
      matchedContactLabel: business.bvnMatchedContactId
        ? this.getContactLabel(business, business.bvnMatchedContactId)
        : null,
      verifiedAt: business.bvnVerifiedAt?.toISOString() ?? null,
    };
  }

  private toRefundBankView(business: Business): PayoutBankView | null {
    if (
      !business.refundBankVerifiedAt ||
      !business.refundBankCode ||
      !business.refundAccountNumber ||
      !business.refundAccountName
    ) {
      return null;
    }

    const digits = business.refundAccountNumber.replace(/\D/g, '');

    return {
      bankCode: business.refundBankCode,
      bankName: business.refundBankName ?? '',
      accountNumberLast4: digits.slice(-4),
      accountName: business.refundAccountName,
      verified: true,
      verifiedAt: business.refundBankVerifiedAt.toISOString(),
    };
  }

  private reconcileBvnContactMatch(business: Business): void {
    if (
      !business.bvnLegalFirstName ||
      !business.bvnLegalLastName ||
      !business.bvnVerifiedAt
    ) {
      business.bvnMatchedContactId = null;
      return;
    }

    business.bvnMatchedContactId = matchBvnNameToContacts(
      {
        firstName: business.bvnLegalFirstName,
        middleName: business.bvnLegalMiddleName,
        lastName: business.bvnLegalLastName,
      },
      this.getContactCandidates(business),
    );
  }

  private async applyVerificationReconciliation(
    business: Business,
  ): Promise<void> {
    if (business.bvnVerifiedAt) {
      this.reconcileBvnContactMatch(business);
    } else {
      business.bvnMatchedContactId = null;
    }

    await this.syncVerifiedFlag(business);
  }

  private async reconcileAndPersistVerification(
    business: Business,
  ): Promise<Business> {
    const previousVerified = business.verified;
    const previousMatchedId = business.bvnMatchedContactId;

    await this.applyVerificationReconciliation(business);

    if (
      business.verified !== previousVerified ||
      business.bvnMatchedContactId !== previousMatchedId
    ) {
      return this.businessesRepository.save(business);
    }

    return business;
  }

  private getBvnHolderName(business: Business): string | null {
    if (!business.bvnLegalFirstName || !business.bvnLegalLastName) {
      return null;
    }

    return (
      formatBvnHolderName({
        firstName: business.bvnLegalFirstName,
        middleName: business.bvnLegalMiddleName,
        lastName: business.bvnLegalLastName,
      }) || null
    );
  }

  private async syncVerifiedFlag(business: Business): Promise<void> {
    const hasActiveVirtualAccount =
      await this.virtualAccountsService.hasActiveBusinessVirtualAccount(
        business.id,
      );

    business.verified = Boolean(
      hasActiveVirtualAccount &&
        business.bvnMatchedContactId &&
        business.bvnVerifiedAt &&
        business.refundBankVerifiedAt,
    );
  }

  private getContactCandidates(business: Business): BvnContactCandidate[] {
    const candidates: BvnContactCandidate[] = [
      {
        id: 'primary',
        firstName: business.contactFirstName,
        lastName: business.contactLastName,
      },
    ];

    for (const contact of business.additionalContacts ?? []) {
      candidates.push({
        id: contact.id,
        firstName: contact.firstName,
        lastName: contact.lastName,
      });
    }

    return candidates;
  }

  private getContactLabel(business: Business, contactId: string): string {
    if (contactId === 'primary') {
      return `${business.contactFirstName} ${business.contactLastName}`.trim();
    }

    const contact = business.additionalContacts?.find(
      (item) => item.id === contactId,
    );

    return contact
      ? `${contact.firstName} ${contact.lastName}`.trim()
      : 'Contact';
  }

  private normalizeContacts(
    contacts: UpdateBusinessSettingsDto['additionalContacts'],
  ): BusinessAdditionalContact[] {
    if (!contacts) {
      return [];
    }

    return contacts
      .map((contact) => ({
        id: contact.id ?? randomUUID(),
        firstName: contact.firstName.trim(),
        lastName: contact.lastName.trim(),
        email: contact.email?.trim() || null,
        phone: contact.phone?.replace(/\s/g, '') || null,
        role: contact.role?.trim() || null,
      }))
      .filter((contact) => contact.firstName || contact.lastName);
  }

  private assertFlutterwaveConfigured(): void {
    if (!this.flutterwaveService.isConfigured()) {
      throw new BadRequestException(
        this.flutterwaveService.getConfigStatus().message ??
          'Flutterwave is not configured.',
      );
    }
  }
}
