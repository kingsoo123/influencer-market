import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Campaign } from '../businesses/entities/campaign.entity';
import { Business } from '../businesses/entities/business.entity';
import { Creator } from '../creators/entities/creator.entity';
import { resolveCreatorHandle } from '../creators/utils/creator-handle.util';
import { NotificationsService } from '../notifications/notifications.service';
import { FlutterwaveService } from './flutterwave.service';
import { CampaignPaymentInstructionsService } from './campaign-payment-instructions.service';
import { BusinessRefundTransfer } from './entities/business-refund-transfer.entity';
import { BusinessVirtualAccount } from './entities/business-virtual-account.entity';
import { CreatorVirtualAccount } from './entities/creator-virtual-account.entity';
import { PaymentDispute } from './entities/payment-dispute.entity';
import { VirtualAccountPayment } from './entities/virtual-account-payment.entity';
import {
  BvnContactCandidate,
  BvnLegalName,
  buildBvnContactMismatchMessage,
  formatBvnHolderName,
} from '../businesses/utils/bvn-name-matching.util';
import {
  buildCreatorVerificationView,
  computeCreatorVerified,
  type CreatorVerificationView,
} from '../creators/utils/creator-verification.util';

export type VirtualAccountView = {
  status: CreatorVirtualAccount['status'];
  accountNumber: string | null;
  bankName: string | null;
  currency: string;
  note: string | null;
  txRef: string | null;
  errorMessage: string | null;
  createdAt: string | null;
  hasBvnOnFile: boolean;
  verifiedContactId?: string | null;
  verifiedContactLabel?: string | null;
  flutterwave: {
    authMode: 'v3' | 'v4' | 'none';
    secretKeySet: boolean;
    secretKeyValid: boolean;
    webhookHashSet: boolean;
    message: string | null;
  };
};

export type BusinessRefundTransferView = {
  id: string;
  amount: string;
  currency: string;
  status: BusinessRefundTransfer['status'];
  payoutBankName: string | null;
  payoutAccountNumberLast4: string | null;
  payoutAccountName: string | null;
  completedAt: string | null;
  createdAt: string;
};

import type { EscrowStatus } from './types/escrow.types';

export type VirtualAccountPaymentView = {
  id: string;
  amount: string;
  currency: string;
  status: string;
  escrowStatus: EscrowStatus;
  payerName: string | null;
  payerBank: string | null;
  campaignId: string | null;
  campaignTitle: string | null;
  platformFee: string | null;
  netAmount: string | null;
  approvedAt: string | null;
  releasedAt: string | null;
  createdAt: string;
};

@Injectable()
export class VirtualAccountsService {
  private readonly logger = new Logger(VirtualAccountsService.name);

  constructor(
    @InjectRepository(CreatorVirtualAccount)
    private readonly virtualAccountsRepository: Repository<CreatorVirtualAccount>,
    @InjectRepository(BusinessVirtualAccount)
    private readonly businessVirtualAccountsRepository: Repository<BusinessVirtualAccount>,
    @InjectRepository(BusinessRefundTransfer)
    private readonly refundTransfersRepository: Repository<BusinessRefundTransfer>,
    @InjectRepository(VirtualAccountPayment)
    private readonly paymentsRepository: Repository<VirtualAccountPayment>,
    @InjectRepository(Creator)
    private readonly creatorsRepository: Repository<Creator>,
    @InjectRepository(Business)
    private readonly businessesRepository: Repository<Business>,
    @InjectRepository(Campaign)
    private readonly campaignsRepository: Repository<Campaign>,
    private readonly flutterwaveService: FlutterwaveService,
    private readonly notificationsService: NotificationsService,
    private readonly campaignPaymentInstructionsService: CampaignPaymentInstructionsService,
  ) {}

  async provisionForCreator(
    creator: Creator,
    bvn?: string,
  ): Promise<VirtualAccountView> {
    const freshCreator = await this.creatorsRepository.findOne({
      where: { id: creator.id },
    });

    if (!freshCreator) {
      throw new BadRequestException('Creator account not found');
    }

    creator = freshCreator;

    const normalizedBvn = (bvn ?? creator.bvn ?? '').replace(/\D/g, '');
    if (!/^[1-9]\d{10}$/.test(normalizedBvn)) {
      throw new BadRequestException(
        bvn || creator.bvn
          ? 'BVN must be exactly 11 digits and cannot start with 0.'
          : 'BVN is required to create a virtual account. Provide it here or during signup.',
      );
    }

    const existing = await this.virtualAccountsRepository.findOne({
      where: { creatorId: creator.id },
    });

    if (existing?.status === 'active' && existing.accountNumber) {
      return this.toView(existing, creator);
    }

    creator.bvn = normalizedBvn;
    await this.creatorsRepository.save(creator);

    const txRef = this.resolveTxRef(creator.id, existing);
    const phoneNumber = this.formatPhoneForFlutterwave(
      creator.countryCode,
      creator.phone,
    );

    const record =
      existing ??
      this.virtualAccountsRepository.create({
        creatorId: creator.id,
        txRef,
        status: 'pending',
        currency: 'NGN',
      });

    record.status = 'pending';
    record.errorMessage = null;
    record.txRef = txRef;
    await this.virtualAccountsRepository.save(record);

    try {
      if (this.flutterwaveService.getAuthMode() === 'v4') {
        const customerId = await this.flutterwaveService.ensureV4Customer({
          email: creator.email,
          phoneNumber,
          countryCode: creator.countryCode,
          firstName: creator.firstName,
          lastName: creator.lastName,
          flutterwaveCustomerId: creator.flutterwaveCustomerId,
        });

        if (customerId !== creator.flutterwaveCustomerId) {
          creator.flutterwaveCustomerId = customerId;
          await this.creatorsRepository.save(creator);
        }
      }

      const response = await this.flutterwaveService.createStaticVirtualAccount({
        email: creator.email,
        txRef,
        phoneNumber,
        countryCode: creator.countryCode,
        firstName: creator.firstName,
        lastName: creator.lastName,
        bvn: normalizedBvn,
        narration: `InfluenceHub - ${creator.firstName} ${creator.lastName}`,
        flutterwaveCustomerId: creator.flutterwaveCustomerId,
      });

      if (response.flutterwaveCustomerId) {
        creator.flutterwaveCustomerId = response.flutterwaveCustomerId;
        await this.creatorsRepository.save(creator);
      }

      record.flwRef = response.flwRef;
      record.orderRef = response.orderRef;
      record.accountNumber = response.accountNumber;
      record.bankName = response.bankName;
      record.note = response.note;
      record.status = 'active';
      record.errorMessage = null;

      const saved = await this.virtualAccountsRepository.save(record);
      await this.syncCreatorVerifiedFlag(creator.id);
      const refreshedCreator = await this.creatorsRepository.findOne({
        where: { id: creator.id },
      });

      return this.toView(saved, refreshedCreator ?? creator);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to create virtual account';

      record.status = 'failed';
      record.errorMessage = message;
      await this.virtualAccountsRepository.save(record);

      this.logger.error(
        `Virtual account provisioning failed for creator ${creator.id}: ${message}`,
      );

      throw new BadRequestException(message);
    }
  }

  async hasActiveCreatorVirtualAccount(creatorId: string): Promise<boolean> {
    const record = await this.virtualAccountsRepository.findOne({
      where: { creatorId },
    });

    return Boolean(record?.status === 'active' && record.accountNumber);
  }

  async syncCreatorVerifiedFlag(creatorId: string): Promise<Creator> {
    const creator = await this.creatorsRepository.findOne({
      where: { id: creatorId },
    });

    if (!creator) {
      throw new BadRequestException('Creator account not found');
    }

    const hasActiveVirtualAccount =
      await this.hasActiveCreatorVirtualAccount(creatorId);

    creator.verified = computeCreatorVerified(creator, hasActiveVirtualAccount);

    return this.creatorsRepository.save(creator);
  }

  async getCreatorVerificationView(
    creator: Creator,
  ): Promise<CreatorVerificationView> {
    const hasActiveVirtualAccount =
      await this.hasActiveCreatorVirtualAccount(creator.id);

    return buildCreatorVerificationView(creator, hasActiveVirtualAccount);
  }

  async getForCreator(creator: Creator): Promise<VirtualAccountView> {
    const flutterwave = this.flutterwaveService.getConfigStatus();
    let record = await this.virtualAccountsRepository.findOne({
      where: { creatorId: creator.id },
    });

    if (
      record &&
      flutterwave.secretKeyValid &&
      record.status === 'failed' &&
      this.isStaleConfigError(record.errorMessage)
    ) {
      record.status = 'pending';
      record.errorMessage = null;
      record = await this.virtualAccountsRepository.save(record);
    }

    if (!record) {
      return {
        status: 'pending',
        accountNumber: null,
        bankName: null,
        currency: 'NGN',
        note: null,
        txRef: null,
        errorMessage: flutterwave.message,
        createdAt: null,
        hasBvnOnFile: this.hasBvnOnFile(creator),
        flutterwave,
      };
    }

    const errorMessage = flutterwave.message
      ? flutterwave.message
      : record.status === 'failed' && !this.isStaleConfigError(record.errorMessage)
        ? record.errorMessage
        : null;

    return {
      ...this.toView(record, creator),
      flutterwave,
      errorMessage,
    };
  }

  async listPaymentsForCreator(
    creator: Creator,
  ): Promise<VirtualAccountPaymentView[]> {
    const payments = await this.paymentsRepository.find({
      where: { creatorId: creator.id },
      order: { createdAt: 'DESC' },
      take: 50,
    });

    const campaignIds = [
      ...new Set(
        payments
          .map((payment) => payment.campaignId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];

    const campaignTitles = new Map<string, string>();
    if (campaignIds.length > 0) {
      const campaigns = await this.campaignsRepository.find({
        where: { id: In(campaignIds) },
      });

      for (const campaign of campaigns) {
        campaignTitles.set(campaign.id, campaign.title);
      }
    }

    return payments.map((payment) => ({
      id: payment.id,
      amount: payment.amount,
      currency: payment.currency,
      status: payment.status,
      escrowStatus: payment.escrowStatus,
      payerName: payment.payerName,
      payerBank: payment.payerBank,
      campaignId: payment.campaignId,
      campaignTitle: payment.campaignId
        ? (campaignTitles.get(payment.campaignId) ?? null)
        : null,
      platformFee: payment.platformFee,
      netAmount: payment.netAmount,
      approvedAt: payment.approvedAt?.toISOString() ?? null,
      releasedAt: payment.releasedAt?.toISOString() ?? null,
      createdAt: payment.createdAt.toISOString(),
    }));
  }

  async handleChargeCompleted(payload: Record<string, unknown>): Promise<void> {
    const data = payload.data as Record<string, unknown> | undefined;
    if (!data) return;

    const paymentType = data.payment_type as string | undefined;
    const eventType = payload['event.type'] as string | undefined;

    if (
      paymentType !== 'bank_transfer' &&
      eventType !== 'BANK_TRANSFER_TRANSACTION'
    ) {
      return;
    }

    const txRef = String(data.tx_ref ?? data.reference ?? '');
    const flutterwaveTransactionId = String(data.id ?? '');
    if (!txRef || !flutterwaveTransactionId) return;

    const existingPayment = await this.paymentsRepository.findOne({
      where: { flutterwaveTransactionId },
    });
    if (existingPayment) return;

    const virtualAccount = await this.virtualAccountsRepository.findOne({
      where: { txRef },
    });

    if (virtualAccount) {
      await this.recordCreatorEscrowPayment(virtualAccount, payload, data, txRef, flutterwaveTransactionId);
      return;
    }

    const businessVirtualAccount =
      await this.businessVirtualAccountsRepository.findOne({
        where: { txRef },
      });

    if (businessVirtualAccount) {
      this.logger.log(
        `Incoming transfer to brand VA ${businessVirtualAccount.businessId} (tx_ref ${txRef}) — dispute refund pool`,
      );
      return;
    }

    this.logger.warn(`No virtual account found for tx_ref ${txRef}`);
  }

  private async recordCreatorEscrowPayment(
    virtualAccount: CreatorVirtualAccount,
    payload: Record<string, unknown>,
    data: Record<string, unknown>,
    txRef: string,
    flutterwaveTransactionId: string,
  ): Promise<void> {
    const meta = (payload.meta_data ?? data.meta) as
      | Record<string, unknown>
      | undefined;

    const payment = this.paymentsRepository.create({
      creatorId: virtualAccount.creatorId,
      virtualAccountId: virtualAccount.id,
      flutterwaveTransactionId,
      txRef,
      flwRef: (data.flw_ref as string | undefined) ?? null,
      amount: String(data.amount ?? '0'),
      currency: (data.currency as string | undefined) ?? 'NGN',
      status: 'pending',
      escrowStatus: 'held',
      payerName: (meta?.originatorname as string | undefined) ?? null,
      payerBank: (meta?.bankname as string | undefined) ?? null,
      payerAccount:
        (meta?.originatoraccountnumber as string | undefined) ?? null,
      rawPayload: payload,
    });

    const saved = await this.paymentsRepository.save(payment);
    const linked = await this.campaignPaymentInstructionsService.tryLinkPaymentToCampaign(
      saved,
    );

    const payerLabel =
      linked.payerName ?? linked.payerBank ?? 'A brand';

    await this.notificationsService.notifyPaymentHeldInEscrow(
      virtualAccount.creatorId,
      'Payment received — held in escrow',
      `${payerLabel} sent ${this.formatNgn(Number(linked.amount))} to your virtual account. Funds are held in escrow until the brand approves your deliverables.`,
      {
        paymentId: linked.id,
        amount: linked.amount,
        currency: linked.currency,
        payerName: linked.payerName,
        payerBank: linked.payerBank,
      },
    );

    if (linked.businessId && linked.campaignId) {
      const [campaign, creator] = await Promise.all([
        this.campaignsRepository.findOne({ where: { id: linked.campaignId } }),
        this.creatorsRepository.findOne({ where: { id: linked.creatorId } }),
      ]);

      if (campaign && creator) {
        const creatorHandle = `@${resolveCreatorHandle(creator.firstName, creator.handle)}`;

        await this.notificationsService.notifyBusinessPaymentReceived(
          linked.businessId,
          'Payment received — held in escrow',
          `Your ${this.formatNgn(Number(linked.amount))} transfer for "${campaign.title}" was received and is held in escrow.`,
          {
            paymentId: linked.id,
            campaignId: campaign.id,
            campaignTitle: campaign.title,
            creatorHandle,
            amount: linked.amount,
            currency: linked.currency,
          },
        );
      }
    }

    this.notificationsService.emitCreatorPaymentUpdated(virtualAccount.creatorId, {
      id: linked.id,
      amount: linked.amount,
      currency: linked.currency,
      status: linked.status,
      escrowStatus: linked.escrowStatus,
      payerName: linked.payerName,
      payerBank: linked.payerBank,
      campaignId: linked.campaignId,
      campaignTitle: linked.campaignId
        ? ((await this.campaignsRepository.findOne({
            where: { id: linked.campaignId },
          }))?.title ?? null)
        : null,
      platformFee: linked.platformFee,
      netAmount: linked.netAmount,
      approvedAt: linked.approvedAt?.toISOString() ?? null,
      releasedAt: linked.releasedAt?.toISOString() ?? null,
      createdAt: linked.createdAt.toISOString(),
    });

    this.logger.log(
      `Escrow payment ${linked.id} recorded for creator ${virtualAccount.creatorId}`,
    );
  }

  async provisionForBusiness(
    business: Business,
    bvn?: string,
    contactId = 'primary',
  ): Promise<VirtualAccountView> {
    const freshBusiness = await this.businessesRepository.findOne({
      where: { id: business.id },
    });

    if (!freshBusiness) {
      throw new BadRequestException('Business account not found');
    }

    business = freshBusiness;
    const normalizedBvn = (bvn ?? business.bvn ?? '').replace(/\D/g, '');

    if (!/^[1-9]\d{10}$/.test(normalizedBvn)) {
      throw new BadRequestException(
        bvn || business.bvn
          ? 'BVN must be exactly 11 digits and cannot start with 0.'
          : 'BVN is required to create your brand virtual account.',
      );
    }

    const existing = await this.businessVirtualAccountsRepository.findOne({
      where: { businessId: business.id },
    });

    if (existing?.status === 'active' && existing.accountNumber) {
      return this.toBusinessView(existing, business);
    }

    const candidates = this.getBusinessContactCandidates(business).filter(
      (contact) => contact.firstName.trim() && contact.lastName.trim(),
    );

    if (candidates.length === 0) {
      throw new BadRequestException(
        'Add at least one contact with a first and last name before creating a virtual account.',
      );
    }

    const contactToUse = this.resolveBusinessContactHint(
      business,
      contactId,
      candidates,
    );
    const bvnLegalName: BvnLegalName = {
      firstName: contactToUse.firstName,
      middleName: null,
      lastName: contactToUse.lastName,
    };

    business.bvn = normalizedBvn;
    await this.businessesRepository.save(business);

    const txRef = this.resolveBusinessTxRef(business.id, existing);
    const phoneNumber = this.formatPhoneForFlutterwave(
      business.countryCode,
      business.phone,
    );

    const record =
      existing ??
      this.businessVirtualAccountsRepository.create({
        businessId: business.id,
        txRef,
        status: 'pending',
        currency: 'NGN',
      });

    record.status = 'pending';
    record.errorMessage = null;
    record.txRef = txRef;
    record.verifiedContactId = contactToUse.id;
    await this.businessVirtualAccountsRepository.save(record);

    try {
      const response = await this.createBusinessVirtualAccountOnFlutterwave(
        business,
        normalizedBvn,
        contactToUse,
        phoneNumber,
        txRef,
      );

      if (response.flutterwaveCustomerId) {
        business.flutterwaveCustomerId = response.flutterwaveCustomerId;
      }

      record.flwRef = response.flwRef;
      record.orderRef = response.orderRef;
      record.accountNumber = response.accountNumber;
      record.bankName = response.bankName;
      record.note = response.note;
      record.status = 'active';
      record.errorMessage = null;
      record.verifiedContactId = contactToUse.id;

      business.bvnLegalFirstName = bvnLegalName.firstName.trim();
      business.bvnLegalMiddleName = bvnLegalName.middleName?.trim() || null;
      business.bvnLegalLastName = bvnLegalName.lastName.trim();
      business.bvnVerifiedAt = new Date();
      business.bvnMatchedContactId = contactToUse.id;

      this.syncBusinessVerifiedFlag(business);

      await this.businessesRepository.save(business);
      const saved = await this.businessVirtualAccountsRepository.save(record);
      return this.toBusinessView(saved, business);
    } catch (error) {
      const message =
        error instanceof BadRequestException
          ? String(error.message)
          : error instanceof Error
            ? error.message
            : 'Unable to create brand virtual account';

      record.status = 'failed';
      record.errorMessage = message;
      await this.businessVirtualAccountsRepository.save(record);

      this.logger.error(
        `Brand virtual account provisioning failed for business ${business.id}: ${message}`,
      );

      if (error instanceof BadRequestException) {
        throw error;
      }

      throw new BadRequestException(
        buildBvnContactMismatchMessage(formatBvnHolderName(bvnLegalName)),
      );
    }
  }

  async getForBusiness(business: Business): Promise<VirtualAccountView> {
    const flutterwave = this.flutterwaveService.getConfigStatus();
    let record = await this.businessVirtualAccountsRepository.findOne({
      where: { businessId: business.id },
    });

    if (
      record &&
      flutterwave.secretKeyValid &&
      record.status === 'failed' &&
      this.isStaleConfigError(record.errorMessage)
    ) {
      record.status = 'pending';
      record.errorMessage = null;
      record = await this.businessVirtualAccountsRepository.save(record);
    }

    if (!record) {
      return {
        status: 'pending',
        accountNumber: null,
        bankName: null,
        currency: 'NGN',
        note: 'Dispute refunds are credited here, then wired to your payout bank.',
        txRef: null,
        errorMessage: flutterwave.message,
        createdAt: null,
        hasBvnOnFile: this.hasBvnOnFile(business),
        verifiedContactId: null,
        verifiedContactLabel: null,
        flutterwave,
      };
    }

    const errorMessage = flutterwave.message
      ? flutterwave.message
      : record.status === 'failed' && !this.isStaleConfigError(record.errorMessage)
        ? record.errorMessage
        : null;

    return {
      ...this.toBusinessView(record, business),
      flutterwave,
      errorMessage,
    };
  }

  async listRefundTransfersForBusiness(
    businessId: string,
  ): Promise<BusinessRefundTransferView[]> {
    const transfers = await this.refundTransfersRepository.find({
      where: { businessId },
      order: { createdAt: 'DESC' },
      take: 25,
    });

    return transfers.map((transfer) => ({
      id: transfer.id,
      amount: transfer.amount,
      currency: transfer.currency,
      status: transfer.status,
      payoutBankName: transfer.payoutBankName,
      payoutAccountNumberLast4: transfer.payoutAccountNumberLast4,
      payoutAccountName: transfer.payoutAccountName,
      completedAt: transfer.completedAt?.toISOString() ?? null,
      createdAt: transfer.createdAt.toISOString(),
    }));
  }

  async processDisputeRefundForBusiness(
    business: Business,
    dispute: PaymentDispute,
    payment: VirtualAccountPayment,
  ): Promise<BusinessRefundTransfer> {
    const campaign = await this.campaignsRepository.findOne({
      where: { id: dispute.campaignId },
    });
    const campaignTitle = campaign?.title ?? 'Campaign';

    const virtualAccount = await this.businessVirtualAccountsRepository.findOne({
      where: { businessId: business.id },
    });

    if (!virtualAccount || virtualAccount.status !== 'active') {
      throw new BadRequestException(
        'Brand must have an active virtual account before dispute refunds can be processed.',
      );
    }

    if (!business.refundBankVerifiedAt || !business.refundAccountNumber) {
      throw new BadRequestException(
        'Brand must have a verified payout bank account before dispute refunds can be processed.',
      );
    }

    const accountDigits = business.refundAccountNumber.replace(/\D/g, '');
    let transfer = await this.refundTransfersRepository.save(
      this.refundTransfersRepository.create({
        businessId: business.id,
        disputeId: dispute.id,
        paymentId: payment.id,
        amount: payment.amount,
        currency: payment.currency,
        status: 'credited_to_va',
      }),
    );

    await this.notificationsService.notifyBusinessDisputeRefundCredited(
      business.id,
      business.email,
      'Dispute refund credited',
      `Your ${this.formatNgn(Number(payment.amount))} dispute refund for "${campaignTitle}" was credited to your InfluenceHub virtual account.`,
      {
        transferId: transfer.id,
        disputeId: dispute.id,
        paymentId: payment.id,
        campaignId: dispute.campaignId,
        campaignTitle,
        amount: payment.amount,
        currency: payment.currency,
      },
    );

    transfer.status = 'payout_initiated';
    transfer.payoutInitiatedAt = new Date();
    transfer.payoutBankCode = business.refundBankCode;
    transfer.payoutBankName = business.refundBankName;
    transfer.payoutAccountNumberLast4 = accountDigits.slice(-4);
    transfer.payoutAccountName = business.refundAccountName;
    transfer = await this.refundTransfersRepository.save(transfer);

    transfer.status = 'completed_to_payout_bank';
    transfer.completedAt = new Date();
    transfer = await this.refundTransfersRepository.save(transfer);

    const bankLabel = business.refundBankName
      ? `${business.refundBankName} ending ${accountDigits.slice(-4)}`
      : 'your payout bank';

    await this.notificationsService.notifyBusinessDisputeRefundWired(
      business.id,
      business.email,
      'Dispute refund wired',
      `Your ${this.formatNgn(Number(payment.amount))} dispute refund for "${campaignTitle}" was wired to ${bankLabel}.`,
      {
        transferId: transfer.id,
        disputeId: dispute.id,
        paymentId: payment.id,
        campaignId: dispute.campaignId,
        campaignTitle,
        amount: payment.amount,
        currency: payment.currency,
        payoutBankName: business.refundBankName,
        payoutAccountNumberLast4: accountDigits.slice(-4),
        payoutAccountName: business.refundAccountName,
      },
    );

    this.logger.log(
      `Dispute refund ${transfer.id} recorded for business ${business.id} (VA → payout bank ledger)`,
    );

    return transfer;
  }

  hasActiveBusinessVirtualAccount(businessId: string): Promise<boolean> {
    return this.businessVirtualAccountsRepository
      .findOne({ where: { businessId } })
      .then((record) => record?.status === 'active' && Boolean(record.accountNumber));
  }

  private formatNgn(value: number): string {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: 'NGN',
    }).format(value);
  }

  private resolveTxRef(
    creatorId: string,
    existing: CreatorVirtualAccount | null,
  ): string {
    if (
      existing?.txRef &&
      existing.status !== 'failed' &&
      this.isValidFlutterwaveReference(existing.txRef)
    ) {
      return existing.txRef;
    }

    const needsUniqueSuffix = Boolean(
      existing?.status === 'failed' || existing?.txRef,
    );

    return this.buildTxRef(
      creatorId,
      needsUniqueSuffix ? Date.now().toString(36) : undefined,
    );
  }

  private buildTxRef(creatorId: string, uniqueSuffix?: string): string {
    const idPart = creatorId.replace(/-/g, '').slice(0, 24);
    let ref = `IH${idPart}`;

    if (uniqueSuffix) {
      ref += uniqueSuffix.replace(/[^a-zA-Z0-9]/g, '');
    }

    ref = ref.replace(/[^a-zA-Z0-9]/g, '').slice(0, 42);

    if (ref.length < 6) {
      return `IH${Date.now().toString(36)}`.slice(0, 42);
    }

    return ref;
  }

  private resolveBusinessTxRef(
    businessId: string,
    existing: BusinessVirtualAccount | null,
  ): string {
    if (
      existing?.txRef &&
      existing.status !== 'failed' &&
      this.isValidFlutterwaveReference(existing.txRef)
    ) {
      return existing.txRef;
    }

    const needsUniqueSuffix = Boolean(
      existing?.status === 'failed' || existing?.txRef,
    );

    return this.buildBusinessTxRef(
      businessId,
      needsUniqueSuffix ? Date.now().toString(36) : undefined,
    );
  }

  private buildBusinessTxRef(businessId: string, uniqueSuffix?: string): string {
    const idPart = businessId.replace(/-/g, '').slice(0, 24);
    let ref = `IB${idPart}`;

    if (uniqueSuffix) {
      ref += uniqueSuffix.replace(/[^a-zA-Z0-9]/g, '');
    }

    ref = ref.replace(/[^a-zA-Z0-9]/g, '').slice(0, 42);

    if (ref.length < 6) {
      return `IB${Date.now().toString(36)}`.slice(0, 42);
    }

    return ref;
  }

  private resolveBusinessContact(
    business: Business,
    contactId: string,
  ): BvnContactCandidate {
    const candidate = this.getBusinessContactCandidates(business).find(
      (contact) => contact.id === contactId,
    );

    if (!candidate) {
      throw new BadRequestException('Select a valid contact for BVN verification.');
    }

    if (!candidate.firstName.trim() || !candidate.lastName.trim()) {
      throw new BadRequestException(
        'The selected contact must have a first and last name before creating a virtual account.',
      );
    }

    return candidate;
  }

  private resolveBusinessContactHint(
    business: Business,
    contactId: string,
    candidates: BvnContactCandidate[],
  ): BvnContactCandidate {
    try {
      return this.resolveBusinessContact(business, contactId);
    } catch {
      return candidates[0];
    }
  }

  private async createBusinessVirtualAccountOnFlutterwave(
    business: Business,
    normalizedBvn: string,
    contact: BvnContactCandidate,
    phoneNumber: string,
    txRef: string,
  ) {
    if (this.flutterwaveService.getAuthMode() === 'v4') {
      const customerId = await this.flutterwaveService.ensureV4Customer({
        email: business.email,
        phoneNumber,
        countryCode: business.countryCode,
        firstName: contact.firstName,
        lastName: contact.lastName,
        flutterwaveCustomerId: business.flutterwaveCustomerId,
      });

      if (customerId !== business.flutterwaveCustomerId) {
        business.flutterwaveCustomerId = customerId;
        await this.businessesRepository.save(business);
      }
    }

    return this.flutterwaveService.createStaticVirtualAccount({
      email: business.email,
      txRef,
      phoneNumber,
      countryCode: business.countryCode,
      firstName: contact.firstName,
      lastName: contact.lastName,
      bvn: normalizedBvn,
      narration: `InfluenceHub Refunds - ${business.companyName}`,
      flutterwaveCustomerId: business.flutterwaveCustomerId,
    });
  }

  private getBusinessContactCandidates(business: Business): BvnContactCandidate[] {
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

  private getBusinessContactLabel(
    business: Business,
    contactId: string,
  ): string | null {
    if (contactId === 'primary') {
      return `${business.contactFirstName} ${business.contactLastName}`.trim();
    }

    const contact = business.additionalContacts?.find(
      (item) => item.id === contactId,
    );

    return contact
      ? `${contact.firstName} ${contact.lastName}`.trim()
      : null;
  }

  private syncBusinessVerifiedFlag(business: Business): void {
    business.verified = Boolean(
      business.bvnMatchedContactId &&
        business.bvnVerifiedAt &&
        business.refundBankVerifiedAt,
    );
  }

  private toBusinessView(
    record: BusinessVirtualAccount,
    business: Business,
  ): VirtualAccountView {
    return {
      status: record.status,
      accountNumber: record.accountNumber,
      bankName: record.bankName,
      currency: record.currency,
      note:
        record.note ??
        'Dispute refunds are credited here, then wired to your payout bank.',
      txRef: record.txRef,
      errorMessage: record.errorMessage,
      createdAt: record.createdAt.toISOString(),
      hasBvnOnFile: this.hasBvnOnFile(business),
      verifiedContactId: record.verifiedContactId,
      verifiedContactLabel: record.verifiedContactId
        ? this.getBusinessContactLabel(business, record.verifiedContactId)
        : null,
      flutterwave: this.flutterwaveService.getConfigStatus(),
    };
  }

  private isValidFlutterwaveReference(ref: string): boolean {
    return /^[a-zA-Z0-9]{6,42}$/.test(ref);
  }

  private formatPhoneForFlutterwave(
    countryCode: string,
    phone: string,
  ): string {
    const digits = phone.replace(/\D/g, '');

    if (countryCode.toUpperCase() === 'NG') {
      if (digits.startsWith('234')) {
        return `0${digits.slice(3)}`;
      }
      if (digits.startsWith('0')) {
        return digits;
      }
      return `0${digits}`;
    }

    return digits;
  }

  private hasBvnOnFile(entity: Creator | Business): boolean {
    return /^[1-9]\d{10}$/.test((entity.bvn ?? '').replace(/\D/g, ''));
  }

  private isStaleConfigError(message: string | null): boolean {
    if (!message) return false;

    const normalized = message.toLowerCase();
    return (
      normalized.includes('not configured') ||
      normalized.includes('flutterwave_secret_key') ||
      normalized.includes('invalid flutterwave_secret_key')
    );
  }

  private toView(
    record: CreatorVirtualAccount,
    creator: Creator,
  ): VirtualAccountView {
    return {
      status: record.status,
      accountNumber: record.accountNumber,
      bankName: record.bankName,
      currency: record.currency,
      note: record.note,
      txRef: record.txRef,
      errorMessage: record.errorMessage,
      createdAt: record.createdAt.toISOString(),
      hasBvnOnFile: this.hasBvnOnFile(creator),
      flutterwave: this.flutterwaveService.getConfigStatus(),
    };
  }
}
