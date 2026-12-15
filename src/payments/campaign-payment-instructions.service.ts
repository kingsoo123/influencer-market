import {
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Business } from '../businesses/entities/business.entity';
import { CampaignInterest } from '../businesses/entities/campaign-interest.entity';
import { Campaign } from '../businesses/entities/campaign.entity';
import { Creator } from '../creators/entities/creator.entity';
import { resolveCreatorHandle } from '../creators/utils/creator-handle.util';
import { CreatorVirtualAccount } from './entities/creator-virtual-account.entity';
import { CampaignPaymentIntent } from './entities/campaign-payment-intent.entity';
import { VirtualAccountPayment } from './entities/virtual-account-payment.entity';
import { PLATFORM_COMMISSION_RATE } from './types/escrow.types';

export type CreatorPaymentInstructionsView = {
  interestId: string;
  creatorId: string;
  creatorHandle: string;
  virtualAccount: {
    accountNumber: string;
    bankName: string;
    currency: string;
  } | null;
  paymentReference: string;
  expectedAmount: string;
  transferCurrency: string;
  budgetLabel: string | null;
  platformFeeRate: number;
  platformFeeAmount: string;
  netToCreator: string;
  paymentStatus:
    | 'awaiting_transfer'
    | 'held_in_escrow'
    | 'released'
    | 'disputed'
    | 'refunded';
  escrowPaymentId: string | null;
};

@Injectable()
export class CampaignPaymentInstructionsService {
  private readonly logger = new Logger(CampaignPaymentInstructionsService.name);

  constructor(
    @InjectRepository(CampaignPaymentIntent)
    private readonly intentsRepository: Repository<CampaignPaymentIntent>,
    @InjectRepository(CampaignInterest)
    private readonly interestsRepository: Repository<CampaignInterest>,
    @InjectRepository(Campaign)
    private readonly campaignsRepository: Repository<Campaign>,
    @InjectRepository(Creator)
    private readonly creatorsRepository: Repository<Creator>,
    @InjectRepository(CreatorVirtualAccount)
    private readonly virtualAccountsRepository: Repository<CreatorVirtualAccount>,
    @InjectRepository(VirtualAccountPayment)
    private readonly paymentsRepository: Repository<VirtualAccountPayment>,
  ) {}

  async listForCampaign(
    business: Business,
    campaignId: string,
  ): Promise<CreatorPaymentInstructionsView[]> {
    const campaign = await this.getOwnedCampaign(business.id, campaignId);
    const acceptedInterests = await this.interestsRepository.find({
      where: { campaignId: campaign.id, status: 'accepted' },
      order: { createdAt: 'ASC' },
    });

    if (!acceptedInterests.length) {
      return [];
    }

    const views: CreatorPaymentInstructionsView[] = [];

    for (const interest of acceptedInterests) {
      const intent = await this.ensureIntent(campaign, business, interest);
      views.push(await this.toInstructionsView(campaign, interest, intent));
    }

    return views;
  }

  async ensureIntentForAcceptedInterest(
    campaign: Campaign,
    business: Business,
    interest: CampaignInterest,
  ): Promise<CampaignPaymentIntent> {
    return this.ensureIntent(campaign, business, interest);
  }

  async cancelIntentForInterest(interestId: string): Promise<void> {
    const intents = await this.intentsRepository.find({
      where: { interestId, status: 'pending' },
    });

    for (const intent of intents) {
      intent.status = 'cancelled';
      await this.intentsRepository.save(intent);
    }
  }

  async tryLinkPaymentToCampaign(
    payment: VirtualAccountPayment,
  ): Promise<VirtualAccountPayment> {
    if (payment.campaignId) {
      return payment;
    }

    const intent = await this.resolveIntentForPayment(payment);
    if (!intent) {
      return payment;
    }

    payment.campaignId = intent.campaignId;
    payment.businessId = intent.businessId;
    payment.interestId = intent.interestId;

    intent.status = 'matched';
    intent.paymentId = payment.id;
    intent.matchedAt = new Date();

    await this.intentsRepository.save(intent);
    const saved = await this.paymentsRepository.save(payment);

    this.logger.log(
      `Linked escrow payment ${saved.id} to campaign ${intent.campaignId} via reference ${intent.paymentReference}`,
    );

    return saved;
  }

  private async ensureIntent(
    campaign: Campaign,
    business: Business,
    interest: CampaignInterest,
  ): Promise<CampaignPaymentIntent> {
    const existing = await this.intentsRepository.findOne({
      where: { interestId: interest.id, status: 'pending' },
    });

    if (existing) {
      return existing;
    }

    const matched = await this.intentsRepository.findOne({
      where: { interestId: interest.id, status: 'matched' },
      order: { matchedAt: 'DESC' },
    });

    if (matched) {
      return matched;
    }

    const acceptedCount = await this.interestsRepository.count({
      where: { campaignId: campaign.id, status: 'accepted' },
    });

    const amountMeta = this.resolveExpectedTransferAmount(campaign, acceptedCount);

    const intent = this.intentsRepository.create({
      campaignId: campaign.id,
      businessId: business.id,
      interestId: interest.id,
      creatorId: interest.creatorId,
      paymentReference: this.buildPaymentReference(campaign.id, interest.id),
      expectedAmount: amountMeta.expectedAmount,
      transferCurrency: amountMeta.transferCurrency,
      budgetLabel: amountMeta.budgetLabel,
      status: 'pending',
      paymentId: null,
      matchedAt: null,
    });

    return this.intentsRepository.save(intent);
  }

  private async resolveIntentForPayment(
    payment: VirtualAccountPayment,
  ): Promise<CampaignPaymentIntent | null> {
    const pendingIntents = await this.intentsRepository.find({
      where: { creatorId: payment.creatorId, status: 'pending' },
      order: { createdAt: 'DESC' },
    });

    if (!pendingIntents.length) {
      return null;
    }

    const haystack = this.buildPaymentSearchHaystack(payment);
    const byReference = pendingIntents.find((intent) =>
      haystack.includes(intent.paymentReference.toLowerCase()),
    );

    if (byReference) {
      return byReference;
    }

    const paymentAmount = Number(payment.amount);
    const byAmount = pendingIntents.filter(
      (intent) =>
        intent.transferCurrency === payment.currency &&
        Math.abs(Number(intent.expectedAmount) - paymentAmount) < 1,
    );

    if (byAmount.length === 1) {
      return byAmount[0];
    }

    if (pendingIntents.length === 1) {
      return pendingIntents[0];
    }

    return null;
  }

  private buildPaymentSearchHaystack(payment: VirtualAccountPayment): string {
    return JSON.stringify(payment.rawPayload ?? {})
      .toLowerCase()
      .concat(' ')
      .concat(payment.txRef.toLowerCase());
  }

  private async toInstructionsView(
    campaign: Campaign,
    interest: CampaignInterest,
    intent: CampaignPaymentIntent,
  ): Promise<CreatorPaymentInstructionsView> {
    const creator = await this.creatorsRepository.findOne({
      where: { id: interest.creatorId },
    });

    if (!creator) {
      throw new NotFoundException('Creator not found');
    }

    const virtualAccount = await this.virtualAccountsRepository.findOne({
      where: { creatorId: interest.creatorId },
    });

    const latestPayment = await this.paymentsRepository.findOne({
      where: { interestId: interest.id },
      order: { createdAt: 'DESC' },
    });

    const grossAmount = Number(intent.expectedAmount);
    const platformFee =
      Math.round(grossAmount * PLATFORM_COMMISSION_RATE * 100) / 100;
    const netAmount = Math.round((grossAmount - platformFee) * 100) / 100;

    return {
      interestId: interest.id,
      creatorId: interest.creatorId,
      creatorHandle: resolveCreatorHandle(creator.firstName, creator.handle),
      virtualAccount:
        virtualAccount?.status === 'active' && virtualAccount.accountNumber
          ? {
              accountNumber: virtualAccount.accountNumber,
              bankName: virtualAccount.bankName ?? 'Bank',
              currency: virtualAccount.currency,
            }
          : null,
      paymentReference: intent.paymentReference,
      expectedAmount: intent.expectedAmount,
      transferCurrency: intent.transferCurrency,
      budgetLabel: intent.budgetLabel,
      platformFeeRate: PLATFORM_COMMISSION_RATE,
      platformFeeAmount: platformFee.toFixed(2),
      netToCreator: netAmount.toFixed(2),
      paymentStatus: this.resolvePaymentStatus(latestPayment),
      escrowPaymentId: latestPayment?.id ?? null,
    };
  }

  private resolvePaymentStatus(
    payment: VirtualAccountPayment | null,
  ): CreatorPaymentInstructionsView['paymentStatus'] {
    if (!payment) {
      return 'awaiting_transfer';
    }

    if (payment.escrowStatus === 'disputed') {
      return 'disputed';
    }

    if (payment.escrowStatus === 'released') {
      return 'released';
    }

    if (payment.escrowStatus === 'refunded') {
      return 'refunded';
    }

    return 'held_in_escrow';
  }

  private resolveExpectedTransferAmount(
    campaign: Campaign,
    acceptedCount: number,
  ): {
    expectedAmount: string;
    transferCurrency: string;
    budgetLabel: string | null;
  } {
    const divisor = Math.max(acceptedCount, 1);
    const perCreatorBudget = Math.round((campaign.budget / divisor) * 100) / 100;
    const budgetLabel = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: campaign.currency,
      maximumFractionDigits: 0,
    }).format(campaign.budget);

    if (campaign.currency.toUpperCase() === 'NGN') {
      return {
        expectedAmount: perCreatorBudget.toFixed(2),
        transferCurrency: 'NGN',
        budgetLabel: `${budgetLabel} campaign budget`,
      };
    }

    return {
      expectedAmount: perCreatorBudget.toFixed(2),
      transferCurrency: 'NGN',
      budgetLabel: `${budgetLabel} campaign budget (transfer the agreed NGN equivalent)`,
    };
  }

  private buildPaymentReference(campaignId: string, interestId: string): string {
    const campaignPart = campaignId.replace(/-/g, '').slice(0, 8);
    const interestPart = interestId.replace(/-/g, '').slice(0, 8);

    return `IH${campaignPart}${interestPart}`.toUpperCase().slice(0, 24);
  }

  private async getOwnedCampaign(
    businessId: string,
    campaignId: string,
  ): Promise<Campaign> {
    const campaign = await this.campaignsRepository.findOne({
      where: { id: campaignId, businessId },
    });

    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }

    return campaign;
  }
}
