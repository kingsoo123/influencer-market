import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Creator } from '../creators/entities/creator.entity';
import { FlutterwaveBank, FlutterwaveService } from './flutterwave.service';
import { VirtualAccountsService } from './virtual-accounts.service';

export type PayoutBankView = {
  bankCode: string;
  bankName: string;
  accountNumberLast4: string;
  accountName: string;
  verified: boolean;
  verifiedAt: string | null;
};

export type ResolvedPayoutBankPreview = {
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
};

@Injectable()
export class PayoutBankService {
  constructor(
    @InjectRepository(Creator)
    private readonly creatorsRepository: Repository<Creator>,
    private readonly flutterwaveService: FlutterwaveService,
    private readonly virtualAccountsService: VirtualAccountsService,
  ) {}

  async listBanks(country = 'NG'): Promise<FlutterwaveBank[]> {
    this.assertFlutterwaveConfigured();

    const banks = await this.flutterwaveService.listBanks(country);
    const uniqueByCode = new Map<string, FlutterwaveBank>();

    for (const bank of banks) {
      if (!uniqueByCode.has(bank.code)) {
        uniqueByCode.set(bank.code, bank);
      }
    }

    return [...uniqueByCode.values()].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }

  async resolvePayoutBank(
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

  async savePayoutBank(
    creator: Creator,
    bankCode: string,
    accountNumber: string,
    country = 'NG',
  ): Promise<PayoutBankView> {
    const preview = await this.resolvePayoutBank(
      bankCode,
      accountNumber,
      country,
    );

    creator.payoutBankCode = preview.bankCode;
    creator.payoutBankName = preview.bankName;
    creator.payoutAccountNumber = preview.accountNumber;
    creator.payoutAccountName = preview.accountName;
    creator.payoutBankVerifiedAt = new Date();

    const saved = await this.creatorsRepository.save(creator);
    await this.virtualAccountsService.syncCreatorVerifiedFlag(saved.id);
    const refreshed = await this.creatorsRepository.findOneOrFail({
      where: { id: saved.id },
    });
    const view = this.toPayoutBankView(refreshed);

    if (!view) {
      throw new BadRequestException('Unable to save payout bank details.');
    }

    return view;
  }

  async clearPayoutBank(creator: Creator): Promise<void> {
    creator.payoutBankCode = null;
    creator.payoutBankName = null;
    creator.payoutAccountNumber = null;
    creator.payoutAccountName = null;
    creator.payoutBankVerifiedAt = null;
    await this.creatorsRepository.save(creator);
    await this.virtualAccountsService.syncCreatorVerifiedFlag(creator.id);
  }

  toPayoutBankView(creator: Creator): PayoutBankView | null {
    if (
      !creator.payoutBankVerifiedAt ||
      !creator.payoutBankCode ||
      !creator.payoutAccountNumber ||
      !creator.payoutAccountName
    ) {
      return null;
    }

    const digits = creator.payoutAccountNumber.replace(/\D/g, '');

    return {
      bankCode: creator.payoutBankCode,
      bankName: creator.payoutBankName ?? '',
      accountNumberLast4: digits.slice(-4),
      accountName: creator.payoutAccountName,
      verified: true,
      verifiedAt: creator.payoutBankVerifiedAt.toISOString(),
    };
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
