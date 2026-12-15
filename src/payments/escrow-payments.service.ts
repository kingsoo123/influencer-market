import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { CampaignDeliverableSubmission } from '../businesses/entities/campaign-deliverable-submission.entity';
import type { DeliverableSubmissionView } from '../businesses/campaign-deliverables.service';
import { Business } from '../businesses/entities/business.entity';
import { CampaignInterest } from '../businesses/entities/campaign-interest.entity';
import { Campaign } from '../businesses/entities/campaign.entity';
import { Creator } from '../creators/entities/creator.entity';
import { resolveCreatorHandle } from '../creators/utils/creator-handle.util';
import { NotificationsService } from '../notifications/notifications.service';
import { PaymentDispute } from './entities/payment-dispute.entity';
import { VirtualAccountPayment } from './entities/virtual-account-payment.entity';
import {
  PLATFORM_COMMISSION_RATE,
  type EscrowStatus,
} from './types/escrow.types';

export type EscrowPaymentView = {
  id: string;
  amount: string;
  currency: string;
  status: string;
  escrowStatus: EscrowStatus;
  payerName: string | null;
  payerBank: string | null;
  creatorId: string;
  creatorHandle: string | null;
  interestId: string | null;
  campaignId: string | null;
  campaignTitle: string | null;
  deliverable: DeliverableSubmissionView | null;
  platformFee: string | null;
  netAmount: string | null;
  approvedAt: string | null;
  releasedAt: string | null;
  disputeId: string | null;
  createdAt: string;
};

export type BusinessEscrowPaymentsSummary = {
  totalCount: number;
  heldCount: number;
  heldAmount: string;
  releasedCount: number;
  releasedAmount: string;
  disputedCount: number;
  refundedCount: number;
};

export type BusinessEscrowPaymentsResponse = {
  summary: BusinessEscrowPaymentsSummary;
  payments: EscrowPaymentView[];
};

type EscrowStatusFilter = EscrowStatus | 'all';

@Injectable()
export class EscrowPaymentsService {
  private readonly logger = new Logger(EscrowPaymentsService.name);

  constructor(
    @InjectRepository(PaymentDispute)
    private readonly disputesRepository: Repository<PaymentDispute>,
    @InjectRepository(VirtualAccountPayment)
    private readonly paymentsRepository: Repository<VirtualAccountPayment>,
    @InjectRepository(Campaign)
    private readonly campaignsRepository: Repository<Campaign>,
    @InjectRepository(CampaignInterest)
    private readonly interestsRepository: Repository<CampaignInterest>,
    @InjectRepository(Creator)
    private readonly creatorsRepository: Repository<Creator>,
    @InjectRepository(CampaignDeliverableSubmission)
    private readonly deliverableSubmissionsRepository: Repository<CampaignDeliverableSubmission>,
    private readonly notificationsService: NotificationsService,
  ) {}

  async listHeldForCampaign(
    business: Business,
    campaignId: string,
  ): Promise<EscrowPaymentView[]> {
    const campaign = await this.getOwnedCampaign(business.id, campaignId);
    const acceptedInterests = await this.interestsRepository.find({
      where: { campaignId: campaign.id, status: 'accepted' },
    });

    if (!acceptedInterests.length) {
      return [];
    }

    const creatorIds = acceptedInterests.map((interest) => interest.creatorId);
    const payments = await this.paymentsRepository.find({
      where: [
        {
          campaignId: campaign.id,
          escrowStatus: In(['held', 'disputed']),
        },
        {
          creatorId: In(creatorIds),
          campaignId: IsNull(),
          escrowStatus: In(['held', 'disputed']),
        },
      ],
      order: { createdAt: 'DESC' },
    });

    const paymentIds = payments.map((payment) => payment.id);
    const openDisputes = paymentIds.length
      ? await this.disputesRepository.find({
          where: {
            paymentId: In(paymentIds),
            status: In(['open', 'under_review']),
          },
        })
      : [];

    const disputeByPaymentId = new Map(
      openDisputes.map((dispute) => [dispute.paymentId, dispute.id]),
    );

    const creators = await this.creatorsRepository.find({
      where: { id: In(creatorIds) },
    });
    const creatorMap = new Map(creators.map((creator) => [creator.id, creator]));

    const interestIds = acceptedInterests.map((interest) => interest.id);
    const submissions = interestIds.length
      ? await this.deliverableSubmissionsRepository.find({
          where: { interestId: In(interestIds) },
        })
      : [];
    const submissionViews = await this.mapDeliverableViews(
      submissions,
      creatorMap,
    );
    const deliverableByInterestId = new Map(
      submissionViews.map((view) => [view.interestId, view]),
    );

    return payments.map((payment) => {
      const interest = acceptedInterests.find(
        (item) => item.creatorId === payment.creatorId,
      );

      return this.toView(
        payment,
        campaign.title,
        acceptedInterests,
        creatorMap.get(payment.creatorId),
        disputeByPaymentId.get(payment.id) ?? null,
        interest
          ? (deliverableByInterestId.get(interest.id) ?? null)
          : null,
      );
    });
  }

  async listAllForBusiness(
    business: Business,
    escrowStatus: EscrowStatusFilter = 'all',
  ): Promise<BusinessEscrowPaymentsResponse> {
    const campaigns = await this.campaignsRepository.find({
      where: { businessId: business.id },
    });
    const campaignIds = campaigns.map((campaign) => campaign.id);
    const campaignTitleById = new Map(
      campaigns.map((campaign) => [campaign.id, campaign.title]),
    );

    const acceptedInterests = campaignIds.length
      ? await this.interestsRepository.find({
          where: { campaignId: In(campaignIds), status: 'accepted' },
        })
      : [];
    const creatorIds = [
      ...new Set(acceptedInterests.map((interest) => interest.creatorId)),
    ];

    const whereClauses: Array<Record<string, unknown>> = [
      { businessId: business.id },
    ];

    if (campaignIds.length) {
      whereClauses.push({ campaignId: In(campaignIds) });
    }

    if (creatorIds.length) {
      whereClauses.push({
        creatorId: In(creatorIds),
        campaignId: IsNull(),
      });
    }

    const rawPayments = whereClauses.length
      ? await this.paymentsRepository.find({
          where: whereClauses as never,
          order: { createdAt: 'DESC' },
          take: 200,
        })
      : [];

    const paymentMap = new Map(
      rawPayments.map((payment) => [payment.id, payment]),
    );
    const allPayments = [...paymentMap.values()].sort(
      (left, right) => right.createdAt.getTime() - left.createdAt.getTime(),
    );

    const summary = this.buildBusinessPaymentsSummary(allPayments);
    const filteredPayments =
      escrowStatus === 'all'
        ? allPayments
        : allPayments.filter(
            (payment) => payment.escrowStatus === escrowStatus,
          );

    if (!filteredPayments.length) {
      return { summary, payments: [] };
    }

    const paymentIds = filteredPayments.map((payment) => payment.id);
    const openDisputes = await this.disputesRepository.find({
      where: {
        paymentId: In(paymentIds),
        status: In(['open', 'under_review']),
      },
    });
    const disputeByPaymentId = new Map(
      openDisputes.map((dispute) => [dispute.paymentId, dispute.id]),
    );

    const paymentCreatorIds = [
      ...new Set(filteredPayments.map((payment) => payment.creatorId)),
    ];
    const creators = paymentCreatorIds.length
      ? await this.creatorsRepository.find({
          where: { id: In(paymentCreatorIds) },
        })
      : [];
    const creatorMap = new Map(creators.map((creator) => [creator.id, creator]));

    const interestIds = acceptedInterests.map((interest) => interest.id);
    const submissions = interestIds.length
      ? await this.deliverableSubmissionsRepository.find({
          where: { interestId: In(interestIds) },
        })
      : [];
    const submissionViews = await this.mapDeliverableViews(
      submissions,
      creatorMap,
    );
    const deliverableByInterestId = new Map(
      submissionViews.map((view) => [view.interestId, view]),
    );

    const payments = filteredPayments.map((payment) => {
      const resolvedCampaignId =
        payment.campaignId ??
        acceptedInterests.find(
          (interest) => interest.creatorId === payment.creatorId,
        )?.campaignId ??
        null;
      const campaignTitle = resolvedCampaignId
        ? (campaignTitleById.get(resolvedCampaignId) ?? null)
        : null;
      const campaignInterests = resolvedCampaignId
        ? acceptedInterests.filter(
            (interest) => interest.campaignId === resolvedCampaignId,
          )
        : acceptedInterests;
      const interest = campaignInterests.find(
        (item) => item.creatorId === payment.creatorId,
      );

      return this.toView(
        payment,
        campaignTitle,
        campaignInterests,
        creatorMap.get(payment.creatorId),
        disputeByPaymentId.get(payment.id) ?? null,
        interest
          ? (deliverableByInterestId.get(interest.id) ?? null)
          : null,
        resolvedCampaignId,
      );
    });

    return { summary, payments };
  }

  async approveForCampaign(
    business: Business,
    campaignId: string,
    paymentId: string,
  ): Promise<EscrowPaymentView> {
    const payment = await this.paymentsRepository.findOne({
      where: { id: paymentId },
    });

    if (payment?.escrowStatus === 'disputed') {
      throw new BadRequestException(
        'This payment is under dispute and cannot be approved until resolved.',
      );
    }

    return this.releasePaymentForCampaign(business, campaignId, paymentId);
  }

  async releasePaymentForCampaign(
    business: Business,
    campaignId: string,
    paymentId: string,
  ): Promise<EscrowPaymentView> {
    const campaign = await this.getOwnedCampaign(business.id, campaignId);
    const payment = await this.paymentsRepository.findOne({
      where: { id: paymentId },
    });

    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    if (payment.escrowStatus !== 'held') {
      throw new BadRequestException('This payment has already been processed.');
    }

    const interest = await this.interestsRepository.findOne({
      where: {
        campaignId: campaign.id,
        creatorId: payment.creatorId,
        status: 'accepted',
      },
    });

    if (!interest) {
      throw new BadRequestException(
        'This payment is from a creator who is not an accepted collaborator on this campaign.',
      );
    }

    const submission = await this.deliverableSubmissionsRepository.findOne({
      where: { interestId: interest.id },
    });

    if (!submission) {
      throw new BadRequestException(
        'The creator has not submitted deliverables yet.',
      );
    }

    if (submission.status !== 'approved') {
      throw new BadRequestException(
        'Deliverables must be approved before escrow can be released.',
      );
    }

    const grossAmount = Number(payment.amount);
    const platformFee =
      Math.round(grossAmount * PLATFORM_COMMISSION_RATE * 100) / 100;
    const netAmount = Math.round((grossAmount - platformFee) * 100) / 100;
    const now = new Date();

    payment.campaignId = campaign.id;
    payment.businessId = business.id;
    payment.interestId = interest.id;
    payment.escrowStatus = 'released';
    payment.status = 'successful';
    payment.platformFee = platformFee.toFixed(2);
    payment.netAmount = netAmount.toFixed(2);
    payment.approvedAt = now;
    payment.releasedAt = now;

    const saved = await this.paymentsRepository.save(payment);

    campaign.status = 'completed';
    await this.campaignsRepository.save(campaign);

    await this.notificationsService.notifyPaymentReleased(
      payment.creatorId,
      'Campaign payment released',
      `${business.companyName} approved your deliverables. ${this.formatNgn(netAmount)} is now available (after 15% platform fee).`,
      {
        paymentId: saved.id,
        campaignId: campaign.id,
        campaignTitle: campaign.title,
        companyName: business.companyName,
        grossAmount: payment.amount,
        platformFee: payment.platformFee!,
        netAmount: payment.netAmount!,
        currency: payment.currency,
      },
    );

    this.notificationsService.emitCreatorPaymentUpdated(payment.creatorId, {
      id: saved.id,
      amount: saved.amount,
      currency: saved.currency,
      status: saved.status,
      escrowStatus: saved.escrowStatus,
      payerName: saved.payerName,
      payerBank: saved.payerBank,
      campaignId: saved.campaignId,
      campaignTitle: campaign.title,
      platformFee: saved.platformFee,
      netAmount: saved.netAmount,
      approvedAt: saved.approvedAt?.toISOString() ?? null,
      releasedAt: saved.releasedAt?.toISOString() ?? null,
      createdAt: saved.createdAt.toISOString(),
    });

    this.logger.log(
      `Escrow payment ${saved.id} released for campaign ${campaign.id}`,
    );

    const creator = await this.creatorsRepository.findOne({
      where: { id: payment.creatorId },
    });

    return this.toView(
      saved,
      campaign.title,
      [interest],
      creator ?? undefined,
      null,
      await this.getDeliverableView(interest.id, creator ?? undefined),
    );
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

  private toView(
    payment: VirtualAccountPayment,
    campaignTitle: string | null,
    interests: CampaignInterest[],
    creator?: Creator,
    disputeId: string | null = null,
    deliverable: DeliverableSubmissionView | null = null,
    resolvedCampaignId: string | null = payment.campaignId,
  ): EscrowPaymentView {
    const interest = interests.find(
      (item) => item.creatorId === payment.creatorId,
    );

    return {
      id: payment.id,
      amount: payment.amount,
      currency: payment.currency,
      status: payment.status,
      escrowStatus: payment.escrowStatus,
      payerName: payment.payerName,
      payerBank: payment.payerBank,
      creatorId: payment.creatorId,
      creatorHandle: creator
        ? resolveCreatorHandle(creator.firstName, creator.handle)
        : null,
      interestId: interest?.id ?? payment.interestId ?? null,
      campaignId: resolvedCampaignId,
      campaignTitle: resolvedCampaignId ? campaignTitle : null,
      deliverable,
      platformFee: payment.platformFee,
      netAmount: payment.netAmount,
      approvedAt: payment.approvedAt?.toISOString() ?? null,
      releasedAt: payment.releasedAt?.toISOString() ?? null,
      disputeId,
      createdAt: payment.createdAt.toISOString(),
    };
  }

  private buildBusinessPaymentsSummary(
    payments: VirtualAccountPayment[],
  ): BusinessEscrowPaymentsSummary {
    let heldAmount = 0;
    let releasedAmount = 0;
    let heldCount = 0;
    let releasedCount = 0;
    let disputedCount = 0;
    let refundedCount = 0;

    for (const payment of payments) {
      const amount = Number(payment.amount);

      if (payment.escrowStatus === 'held') {
        heldCount += 1;
        heldAmount += Number.isNaN(amount) ? 0 : amount;
      }

      if (payment.escrowStatus === 'released') {
        releasedCount += 1;
        releasedAmount += Number.isNaN(amount) ? 0 : amount;
      }

      if (payment.escrowStatus === 'disputed') {
        disputedCount += 1;
      }

      if (payment.escrowStatus === 'refunded') {
        refundedCount += 1;
      }
    }

    return {
      totalCount: payments.length,
      heldCount,
      heldAmount: heldAmount.toFixed(2),
      releasedCount,
      releasedAmount: releasedAmount.toFixed(2),
      disputedCount,
      refundedCount,
    };
  }

  private async getDeliverableView(
    interestId: string,
    creator?: Creator,
  ): Promise<DeliverableSubmissionView | null> {
    const submission = await this.deliverableSubmissionsRepository.findOne({
      where: { interestId },
    });

    if (!submission) {
      return null;
    }

    const views = await this.mapDeliverableViews(
      [submission],
      creator ? new Map([[creator.id, creator]]) : new Map(),
    );

    return views[0] ?? null;
  }

  private async mapDeliverableViews(
    submissions: CampaignDeliverableSubmission[],
    creatorMap: Map<string, Creator>,
  ): Promise<DeliverableSubmissionView[]> {
    const missingCreatorIds = [
      ...new Set(
        submissions
          .map((submission) => submission.creatorId)
          .filter((creatorId) => !creatorMap.has(creatorId)),
      ),
    ];

    if (missingCreatorIds.length) {
      const creators = await this.creatorsRepository.find({
        where: { id: In(missingCreatorIds) },
      });

      for (const creator of creators) {
        creatorMap.set(creator.id, creator);
      }
    }

    return submissions.map((submission) => {
      const creator = creatorMap.get(submission.creatorId);

      return {
        id: submission.id,
        campaignId: submission.campaignId,
        interestId: submission.interestId,
        creatorId: submission.creatorId,
        creatorHandle: creator
          ? resolveCreatorHandle(creator.firstName, creator.handle)
          : null,
        status: submission.status,
        summary: submission.summary,
        links: submission.links ?? [],
        notes: submission.notes,
        brandFeedback: submission.brandFeedback,
        submittedAt: submission.submittedAt.toISOString(),
        reviewedAt: submission.reviewedAt?.toISOString() ?? null,
        createdAt: submission.createdAt.toISOString(),
        updatedAt: submission.updatedAt.toISOString(),
      };
    });
  }

  private formatNgn(value: number): string {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: 'NGN',
    }).format(value);
  }
}
