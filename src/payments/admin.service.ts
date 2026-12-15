import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Business } from '../businesses/entities/business.entity';
import { Campaign } from '../businesses/entities/campaign.entity';
import { Creator } from '../creators/entities/creator.entity';
import { resolveCreatorHandle } from '../creators/utils/creator-handle.util';
import { CreatorVirtualAccount } from './entities/creator-virtual-account.entity';
import { BusinessRefundTransfer } from './entities/business-refund-transfer.entity';
import type { BusinessRefundTransferStatus } from './entities/business-refund-transfer.entity';
import { PaymentDispute } from './entities/payment-dispute.entity';
import { VirtualAccountPayment } from './entities/virtual-account-payment.entity';
import type { EscrowStatus } from './types/escrow.types';

export type AdminPaymentsSort =
  | 'newest'
  | 'oldest'
  | 'amount_high'
  | 'amount_low';

export type AdminPaymentsFilters = {
  escrowStatus?: EscrowStatus;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  minAmount?: string;
  maxAmount?: string;
  sort?: AdminPaymentsSort;
};

export type AdminPaymentsListResponse = {
  items: AdminPaymentSummary[];
  total: number;
};

export type AdminRefundTransfersSort =
  | 'newest'
  | 'oldest'
  | 'amount_high'
  | 'amount_low';

export type AdminRefundTransfersFilters = {
  status?: BusinessRefundTransferStatus;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  minAmount?: string;
  maxAmount?: string;
  sort?: AdminRefundTransfersSort;
};

export type AdminRefundTransferSummary = {
  id: string;
  amount: string;
  currency: string;
  status: BusinessRefundTransferStatus;
  businessId: string;
  companyName: string;
  campaignId: string | null;
  campaignTitle: string | null;
  disputeId: string;
  paymentId: string;
  payoutBankName: string | null;
  payoutAccountNumberLast4: string | null;
  payoutAccountName: string | null;
  payoutInitiatedAt: string | null;
  completedAt: string | null;
  createdAt: string;
};

export type AdminRefundTransfersListResponse = {
  items: AdminRefundTransferSummary[];
  total: number;
};

export type AdminOverview = {
  disputes: {
    open: number;
    underReview: number;
    resolved: number;
    total: number;
  };
  payments: {
    held: number;
    disputed: number;
    released: number;
    refunded: number;
    heldAmount: string;
    releasedAmount: string;
  };
  platform: {
    creators: number;
    businesses: number;
    activeCampaigns: number;
    virtualAccounts: number;
  };
  recentOpenDisputes: AdminDisputeSummary[];
  recentPayments: AdminPaymentSummary[];
  refundTransfers: {
    total: number;
    completed: number;
    inProgress: number;
    failed: number;
  };
  recentRefundTransfers: AdminRefundTransferSummary[];
};

export type AdminDisputeSummary = {
  id: string;
  campaignTitle: string;
  companyName: string;
  creatorHandle: string | null;
  paymentAmount: string;
  status: PaymentDispute['status'];
  openedBy: PaymentDispute['openedBy'];
  reason: string;
  createdAt: string;
};

export type AdminPaymentSummary = {
  id: string;
  amount: string;
  currency: string;
  escrowStatus: EscrowStatus;
  status: string;
  payerName: string | null;
  creatorHandle: string | null;
  campaignTitle: string | null;
  createdAt: string;
};

export type AdminCreatorSummary = {
  id: string;
  name: string;
  email: string;
  handle: string | null;
  verified: boolean;
  hasVirtualAccount: boolean;
  paymentCount: number;
  createdAt: string;
};

export type AdminBusinessSummary = {
  id: string;
  companyName: string;
  email: string;
  contactName: string;
  verified: boolean;
  campaignCount: number;
  createdAt: string;
};

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(PaymentDispute)
    private readonly disputesRepository: Repository<PaymentDispute>,
    @InjectRepository(VirtualAccountPayment)
    private readonly paymentsRepository: Repository<VirtualAccountPayment>,
    @InjectRepository(Creator)
    private readonly creatorsRepository: Repository<Creator>,
    @InjectRepository(Business)
    private readonly businessesRepository: Repository<Business>,
    @InjectRepository(Campaign)
    private readonly campaignsRepository: Repository<Campaign>,
    @InjectRepository(CreatorVirtualAccount)
    private readonly virtualAccountsRepository: Repository<CreatorVirtualAccount>,
    @InjectRepository(BusinessRefundTransfer)
    private readonly refundTransfersRepository: Repository<BusinessRefundTransfer>,
  ) {}

  async getOverview(): Promise<AdminOverview> {
    const [
      openDisputes,
      underReviewDisputes,
      resolvedDisputes,
      heldPayments,
      disputedPayments,
      releasedPayments,
      refundedPayments,
      creators,
      businesses,
      activeCampaigns,
      virtualAccounts,
      recentDisputes,
      recentPayments,
      recentRefundTransfers,
      refundTransferCounts,
    ] = await Promise.all([
      this.disputesRepository.count({ where: { status: 'open' } }),
      this.disputesRepository.count({ where: { status: 'under_review' } }),
      this.disputesRepository.count({ where: { status: 'resolved' } }),
      this.paymentsRepository.find({ where: { escrowStatus: 'held' } }),
      this.paymentsRepository.count({ where: { escrowStatus: 'disputed' } }),
      this.paymentsRepository.find({ where: { escrowStatus: 'released' } }),
      this.paymentsRepository.count({ where: { escrowStatus: 'refunded' } }),
      this.creatorsRepository.count(),
      this.businessesRepository.count(),
      this.campaignsRepository.count({ where: { status: 'active' } }),
      this.virtualAccountsRepository.count({ where: { status: 'active' } }),
      this.disputesRepository.find({
        where: { status: In(['open', 'under_review']) },
        order: { createdAt: 'ASC' },
        take: 5,
      }),
      this.paymentsRepository.find({
        where: { escrowStatus: In(['held', 'disputed']) },
        order: { createdAt: 'DESC' },
        take: 5,
      }),
      this.refundTransfersRepository.find({
        order: { createdAt: 'DESC' },
        take: 5,
      }),
      Promise.all([
        this.refundTransfersRepository.count(),
        this.refundTransfersRepository.count({
          where: { status: 'completed_to_payout_bank' },
        }),
        this.refundTransfersRepository.count({
          where: { status: In(['credited_to_va', 'payout_initiated']) },
        }),
        this.refundTransfersRepository.count({ where: { status: 'failed' } }),
      ]),
    ]);

    const disputeSummaries = await this.mapDisputeSummaries(recentDisputes);
    const paymentSummaries = await this.mapPaymentSummaries(recentPayments);
    const refundTransferSummaries =
      await this.mapRefundTransferSummaries(recentRefundTransfers);
    const [
      refundTransferTotal,
      refundTransferCompleted,
      refundTransferInProgress,
      refundTransferFailed,
    ] = refundTransferCounts;

    return {
      disputes: {
        open: openDisputes,
        underReview: underReviewDisputes,
        resolved: resolvedDisputes,
        total: openDisputes + underReviewDisputes + resolvedDisputes,
      },
      payments: {
        held: heldPayments.length,
        disputed: disputedPayments,
        released: releasedPayments.length,
        refunded: refundedPayments,
        heldAmount: this.sumAmounts(heldPayments),
        releasedAmount: this.sumAmounts(releasedPayments),
      },
      platform: {
        creators,
        businesses,
        activeCampaigns,
        virtualAccounts,
      },
      recentOpenDisputes: disputeSummaries,
      recentPayments: paymentSummaries,
      refundTransfers: {
        total: refundTransferTotal,
        completed: refundTransferCompleted,
        inProgress: refundTransferInProgress,
        failed: refundTransferFailed,
      },
      recentRefundTransfers: refundTransferSummaries,
    };
  }

  async listRefundTransfers(
    filters: AdminRefundTransfersFilters = {},
  ): Promise<AdminRefundTransfersListResponse> {
    const qb = this.refundTransfersRepository
      .createQueryBuilder('transfer')
      .leftJoin(
        Business,
        'business',
        'business.id::text = transfer.businessId',
      )
      .leftJoin(
        PaymentDispute,
        'dispute',
        'dispute.id::text = transfer.disputeId',
      )
      .leftJoin(
        Campaign,
        'campaign',
        'campaign.id::text = dispute.campaignId',
      );

    if (filters.status) {
      qb.andWhere('transfer.status = :status', { status: filters.status });
    }

    const search = filters.search?.trim();
    if (search) {
      qb.andWhere(
        `(
          business.companyName ILIKE :search OR
          business.email ILIKE :search OR
          campaign.title ILIKE :search OR
          transfer.payoutBankName ILIKE :search OR
          transfer.payoutAccountName ILIKE :search OR
          CAST(transfer.amount AS TEXT) ILIKE :search OR
          transfer.id::text ILIKE :search OR
          transfer.disputeId::text ILIKE :search
        )`,
        { search: `%${search}%` },
      );
    }

    if (filters.dateFrom) {
      const dateFrom = new Date(filters.dateFrom);
      dateFrom.setHours(0, 0, 0, 0);
      qb.andWhere('transfer.createdAt >= :dateFrom', { dateFrom });
    }

    if (filters.dateTo) {
      const dateTo = new Date(filters.dateTo);
      dateTo.setHours(23, 59, 59, 999);
      qb.andWhere('transfer.createdAt <= :dateTo', { dateTo });
    }

    if (filters.minAmount) {
      qb.andWhere('transfer.amount >= :minAmount', {
        minAmount: filters.minAmount,
      });
    }

    if (filters.maxAmount) {
      qb.andWhere('transfer.amount <= :maxAmount', {
        maxAmount: filters.maxAmount,
      });
    }

    switch (filters.sort) {
      case 'oldest':
        qb.orderBy('transfer.createdAt', 'ASC');
        break;
      case 'amount_high':
        qb.orderBy('transfer.amount', 'DESC');
        break;
      case 'amount_low':
        qb.orderBy('transfer.amount', 'ASC');
        break;
      default:
        qb.orderBy('transfer.createdAt', 'DESC');
    }

    qb.take(200);

    const [transfers, total] = await qb.getManyAndCount();

    return {
      items: await this.mapRefundTransferSummaries(transfers),
      total,
    };
  }

  async listPayments(
    filters: AdminPaymentsFilters = {},
  ): Promise<AdminPaymentsListResponse> {
    const qb = this.paymentsRepository
      .createQueryBuilder('payment')
      .leftJoin(
        Creator,
        'creator',
        'creator.id::text = payment.creatorId',
      )
      .leftJoin(
        Campaign,
        'campaign',
        'campaign.id::text = payment.campaignId',
      );

    if (filters.escrowStatus) {
      qb.andWhere('payment.escrowStatus = :escrowStatus', {
        escrowStatus: filters.escrowStatus,
      });
    }

    const search = filters.search?.trim();
    if (search) {
      qb.andWhere(
        `(
          payment.payerName ILIKE :search OR
          payment.payerBank ILIKE :search OR
          creator.firstName ILIKE :search OR
          creator.lastName ILIKE :search OR
          creator.handle ILIKE :search OR
          creator.email ILIKE :search OR
          campaign.title ILIKE :search OR
          CAST(payment.amount AS TEXT) ILIKE :search OR
          payment.id::text ILIKE :search
        )`,
        { search: `%${search}%` },
      );
    }

    if (filters.dateFrom) {
      qb.andWhere('payment.createdAt >= :dateFrom', {
        dateFrom: new Date(filters.dateFrom),
      });
    }

    if (filters.dateTo) {
      const dateTo = new Date(filters.dateTo);
      dateTo.setHours(23, 59, 59, 999);
      qb.andWhere('payment.createdAt <= :dateTo', { dateTo });
    }

    if (filters.minAmount) {
      qb.andWhere('payment.amount >= :minAmount', {
        minAmount: filters.minAmount,
      });
    }

    if (filters.maxAmount) {
      qb.andWhere('payment.amount <= :maxAmount', {
        maxAmount: filters.maxAmount,
      });
    }

    switch (filters.sort) {
      case 'oldest':
        qb.orderBy('payment.createdAt', 'ASC');
        break;
      case 'amount_high':
        qb.orderBy('payment.amount', 'DESC');
        break;
      case 'amount_low':
        qb.orderBy('payment.amount', 'ASC');
        break;
      default:
        qb.orderBy('payment.createdAt', 'DESC');
    }

    qb.take(200);

    const [payments, total] = await qb.getManyAndCount();

    return {
      items: await this.mapPaymentSummaries(payments),
      total,
    };
  }

  async listCreators(): Promise<AdminCreatorSummary[]> {
    const creators = await this.creatorsRepository.find({
      order: { createdAt: 'DESC' },
      take: 100,
    });

    if (!creators.length) return [];

    const creatorIds = creators.map((creator) => creator.id);
    const [virtualAccounts, paymentCounts] = await Promise.all([
      this.virtualAccountsRepository.find({
        where: { creatorId: In(creatorIds), status: 'active' },
      }),
      this.paymentsRepository
        .createQueryBuilder('payment')
        .select('payment.creatorId', 'creatorId')
        .addSelect('COUNT(*)', 'count')
        .where('payment.creatorId IN (:...creatorIds)', { creatorIds })
        .groupBy('payment.creatorId')
        .getRawMany<{ creatorId: string; count: string }>(),
    ]);

    const vaSet = new Set(virtualAccounts.map((va) => va.creatorId));
    const countMap = new Map(
      paymentCounts.map((row) => [row.creatorId, Number(row.count)]),
    );

    return creators.map((creator) => ({
      id: creator.id,
      name: `${creator.firstName} ${creator.lastName}`.trim(),
      email: creator.email,
      handle: resolveCreatorHandle(creator.firstName, creator.handle),
      verified: creator.verified,
      hasVirtualAccount: vaSet.has(creator.id),
      paymentCount: countMap.get(creator.id) ?? 0,
      createdAt: creator.createdAt.toISOString(),
    }));
  }

  async listBusinesses(): Promise<AdminBusinessSummary[]> {
    const businesses = await this.businessesRepository.find({
      order: { createdAt: 'DESC' },
      take: 100,
    });

    if (!businesses.length) return [];

    const businessIds = businesses.map((business) => business.id);
    const campaignCounts = await this.campaignsRepository
      .createQueryBuilder('campaign')
      .select('campaign.businessId', 'businessId')
      .addSelect('COUNT(*)', 'count')
      .where('campaign.businessId IN (:...businessIds)', { businessIds })
      .groupBy('campaign.businessId')
      .getRawMany<{ businessId: string; count: string }>();

    const countMap = new Map(
      campaignCounts.map((row) => [row.businessId, Number(row.count)]),
    );

    return businesses.map((business) => ({
      id: business.id,
      companyName: business.companyName,
      email: business.email,
      contactName: `${business.contactFirstName} ${business.contactLastName}`.trim(),
      verified: business.verified,
      campaignCount: countMap.get(business.id) ?? 0,
      createdAt: business.createdAt.toISOString(),
    }));
  }

  private async mapDisputeSummaries(
    disputes: PaymentDispute[],
  ): Promise<AdminDisputeSummary[]> {
    if (!disputes.length) return [];

    const [campaigns, businesses, creators, payments] = await Promise.all([
      this.campaignsRepository.find({
        where: { id: In(disputes.map((d) => d.campaignId)) },
      }),
      this.businessesRepository.find({
        where: { id: In(disputes.map((d) => d.businessId)) },
      }),
      this.creatorsRepository.find({
        where: { id: In(disputes.map((d) => d.creatorId)) },
      }),
      this.paymentsRepository.find({
        where: { id: In(disputes.map((d) => d.paymentId)) },
      }),
    ]);

    const campaignMap = new Map(campaigns.map((c) => [c.id, c]));
    const businessMap = new Map(businesses.map((b) => [b.id, b]));
    const creatorMap = new Map(creators.map((c) => [c.id, c]));
    const paymentMap = new Map(payments.map((p) => [p.id, p]));

    return disputes
      .map((dispute) => {
        const campaign = campaignMap.get(dispute.campaignId);
        const business = businessMap.get(dispute.businessId);
        const creator = creatorMap.get(dispute.creatorId);
        const payment = paymentMap.get(dispute.paymentId);

        if (!campaign || !business || !payment) return null;

        return {
          id: dispute.id,
          campaignTitle: campaign.title,
          companyName: business.companyName,
          creatorHandle: creator
            ? resolveCreatorHandle(creator.firstName, creator.handle)
            : null,
          paymentAmount: payment.amount,
          status: dispute.status,
          openedBy: dispute.openedBy,
          reason: dispute.reason as string,
          createdAt: dispute.createdAt.toISOString(),
        } satisfies AdminDisputeSummary;
      })
      .filter((item): item is AdminDisputeSummary => item !== null);
  }

  private async mapPaymentSummaries(
    payments: VirtualAccountPayment[],
  ): Promise<AdminPaymentSummary[]> {
    if (!payments.length) return [];

    const creatorIds = [...new Set(payments.map((p) => p.creatorId))];
    const campaignIds = [
      ...new Set(
        payments
          .map((p) => p.campaignId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];

    const [creators, campaigns] = await Promise.all([
      this.creatorsRepository.find({ where: { id: In(creatorIds) } }),
      campaignIds.length
        ? this.campaignsRepository.find({ where: { id: In(campaignIds) } })
        : Promise.resolve([]),
    ]);

    const creatorMap = new Map(creators.map((c) => [c.id, c]));
    const campaignMap = new Map(campaigns.map((c) => [c.id, c]));

    return payments.map((payment) => {
      const creator = creatorMap.get(payment.creatorId);
      return {
        id: payment.id,
        amount: payment.amount,
        currency: payment.currency,
        escrowStatus: payment.escrowStatus,
        status: payment.status,
        payerName: payment.payerName,
        creatorHandle: creator
          ? resolveCreatorHandle(creator.firstName, creator.handle)
          : null,
        campaignTitle: payment.campaignId
          ? (campaignMap.get(payment.campaignId)?.title ?? null)
          : null,
        createdAt: payment.createdAt.toISOString(),
      };
    });
  }

  private async mapRefundTransferSummaries(
    transfers: BusinessRefundTransfer[],
  ): Promise<AdminRefundTransferSummary[]> {
    if (!transfers.length) return [];

    const businessIds = [...new Set(transfers.map((item) => item.businessId))];
    const disputeIds = [...new Set(transfers.map((item) => item.disputeId))];

    const [businesses, disputes] = await Promise.all([
      this.businessesRepository.find({ where: { id: In(businessIds) } }),
      this.disputesRepository.find({ where: { id: In(disputeIds) } }),
    ]);

    const businessMap = new Map(businesses.map((item) => [item.id, item]));
    const disputeMap = new Map(disputes.map((item) => [item.id, item]));
    const campaignIds = [
      ...new Set(disputes.map((item) => item.campaignId)),
    ];
    const campaigns = campaignIds.length
      ? await this.campaignsRepository.find({ where: { id: In(campaignIds) } })
      : [];
    const campaignMap = new Map(campaigns.map((item) => [item.id, item]));

    return transfers.map((transfer) => {
      const business = businessMap.get(transfer.businessId);
      const dispute = disputeMap.get(transfer.disputeId);
      const campaign = dispute
        ? campaignMap.get(dispute.campaignId)
        : undefined;

      return {
        id: transfer.id,
        amount: transfer.amount,
        currency: transfer.currency,
        status: transfer.status,
        businessId: transfer.businessId,
        companyName: business?.companyName ?? 'Unknown brand',
        campaignId: dispute?.campaignId ?? null,
        campaignTitle: campaign?.title ?? null,
        disputeId: transfer.disputeId,
        paymentId: transfer.paymentId,
        payoutBankName: transfer.payoutBankName,
        payoutAccountNumberLast4: transfer.payoutAccountNumberLast4,
        payoutAccountName: transfer.payoutAccountName,
        payoutInitiatedAt: transfer.payoutInitiatedAt?.toISOString() ?? null,
        completedAt: transfer.completedAt?.toISOString() ?? null,
        createdAt: transfer.createdAt.toISOString(),
      };
    });
  }

  private sumAmounts(payments: VirtualAccountPayment[]): string {
    const total = payments.reduce(
      (sum, payment) => sum + Number(payment.amount),
      0,
    );
    return total.toFixed(2);
  }
}
