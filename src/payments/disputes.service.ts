import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Business } from '../businesses/entities/business.entity';
import { CampaignInterest } from '../businesses/entities/campaign-interest.entity';
import { Campaign } from '../businesses/entities/campaign.entity';
import { Creator } from '../creators/entities/creator.entity';
import { resolveCreatorHandle } from '../creators/utils/creator-handle.util';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { OpenDisputeDto } from './dto/open-dispute.dto';
import { ResolveDisputeDto } from './dto/resolve-dispute.dto';
import { PaymentDispute } from './entities/payment-dispute.entity';
import { VirtualAccountPayment } from './entities/virtual-account-payment.entity';
import { EscrowPaymentsService } from './escrow-payments.service';
import { VirtualAccountsService } from './virtual-accounts.service';
import type { DisputeOpenedBy } from './types/escrow.types';

export type DisputeView = {
  id: string;
  paymentId: string;
  campaignId: string;
  campaignTitle: string;
  businessId: string;
  companyName: string;
  creatorId: string;
  creatorHandle: string | null;
  openedBy: DisputeOpenedBy;
  reason: string;
  description: string;
  status: PaymentDispute['status'];
  resolution: PaymentDispute['resolution'];
  adminNotes: string | null;
  paymentAmount: string;
  paymentCurrency: string;
  paymentEscrowStatus: VirtualAccountPayment['escrowStatus'];
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

@Injectable()
export class DisputesService {
  private readonly logger = new Logger(DisputesService.name);

  constructor(
    @InjectRepository(PaymentDispute)
    private readonly disputesRepository: Repository<PaymentDispute>,
    @InjectRepository(VirtualAccountPayment)
    private readonly paymentsRepository: Repository<VirtualAccountPayment>,
    @InjectRepository(Campaign)
    private readonly campaignsRepository: Repository<Campaign>,
    @InjectRepository(CampaignInterest)
    private readonly interestsRepository: Repository<CampaignInterest>,
    @InjectRepository(Business)
    private readonly businessesRepository: Repository<Business>,
    @InjectRepository(Creator)
    private readonly creatorsRepository: Repository<Creator>,
    private readonly escrowPaymentsService: EscrowPaymentsService,
    private readonly virtualAccountsService: VirtualAccountsService,
    private readonly notificationsService: NotificationsService,
    private readonly notificationsGateway: NotificationsGateway,
  ) {}

  async openByBusiness(
    business: Business,
    campaignId: string,
    paymentId: string,
    dto: OpenDisputeDto,
  ): Promise<DisputeView> {
    const campaign = await this.getOwnedCampaign(business.id, campaignId);
    const payment = await this.getHeldPayment(paymentId);

    const interest = await this.requireAcceptedInterest(
      campaign.id,
      payment.creatorId,
    );

    await this.assertNoOpenDispute(payment.id);

    payment.campaignId = campaign.id;
    payment.businessId = business.id;
    payment.interestId = interest.id;
    payment.escrowStatus = 'disputed';
    payment.status = 'disputed';
    await this.paymentsRepository.save(payment);

    const dispute = await this.disputesRepository.save(
      this.disputesRepository.create({
        paymentId: payment.id,
        campaignId: campaign.id,
        businessId: business.id,
        creatorId: payment.creatorId,
        openedBy: 'brand',
        reason: dto.reason,
        description: dto.description.trim(),
        status: 'open',
      }),
    );

    await this.notificationsService.notifyPaymentDisputeOpened(
      payment.creatorId,
      'Payment dispute opened',
      `${business.companyName} opened a dispute on a ${this.formatNgn(Number(payment.amount))} escrow payment for "${campaign.title}".`,
      this.buildDisputeNotificationData(dispute, campaign, business, payment),
    );

    this.logger.log(`Dispute ${dispute.id} opened by business ${business.id}`);

    return this.toView(dispute, campaign, business, payment);
  }

  async listForBusiness(businessId: string): Promise<DisputeView[]> {
    const disputes = await this.disputesRepository.find({
      where: { businessId },
      order: { createdAt: 'DESC' },
      take: 50,
    });

    return this.mapDisputes(disputes);
  }

  async listOpenForAdmin(): Promise<DisputeView[]> {
    return this.listForAdmin('active');
  }

  async listForAdmin(status?: string): Promise<DisputeView[]> {
    let disputes: PaymentDispute[];

    if (
      status === 'open' ||
      status === 'under_review' ||
      status === 'resolved'
    ) {
      disputes = await this.disputesRepository.find({
        where: { status },
        order: { createdAt: 'DESC' },
        take: 100,
      });
    } else if (!status || status === 'active') {
      disputes = await this.disputesRepository.find({
        where: { status: In(['open', 'under_review']) },
        order: { createdAt: 'ASC' },
        take: 100,
      });
    } else {
      disputes = await this.disputesRepository.find({
        order: { createdAt: 'DESC' },
        take: 100,
      });
    }

    return this.mapDisputes(disputes);
  }

  async getByIdForAdmin(disputeId: string): Promise<DisputeView> {
    const dispute = await this.disputesRepository.findOne({
      where: { id: disputeId },
    });

    if (!dispute) {
      throw new NotFoundException('Dispute not found');
    }

    const mapped = await this.mapDisputes([dispute]);
    if (!mapped[0]) {
      throw new NotFoundException('Dispute not found');
    }

    return mapped[0];
  }

  async markUnderReview(disputeId: string): Promise<DisputeView> {
    const dispute = await this.disputesRepository.findOne({
      where: { id: disputeId },
    });

    if (!dispute) {
      throw new NotFoundException('Dispute not found');
    }

    if (dispute.status === 'resolved') {
      throw new BadRequestException('Resolved disputes cannot be updated.');
    }

    dispute.status = 'under_review';
    const saved = await this.disputesRepository.save(dispute);
    const mapped = await this.mapDisputes([saved]);

    if (!mapped[0]) {
      throw new NotFoundException('Dispute not found');
    }

    return mapped[0];
  }

  async resolveByAdmin(
    disputeId: string,
    dto: ResolveDisputeDto,
  ): Promise<DisputeView> {
    const dispute = await this.disputesRepository.findOne({
      where: { id: disputeId },
    });

    if (!dispute) {
      throw new NotFoundException('Dispute not found');
    }

    if (dispute.status === 'resolved') {
      throw new BadRequestException('This dispute is already resolved.');
    }

    const payment = await this.paymentsRepository.findOne({
      where: { id: dispute.paymentId },
    });

    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    const campaign = await this.campaignsRepository.findOne({
      where: { id: dispute.campaignId },
    });

    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }

    const business = await this.businessesRepository.findOne({
      where: { id: dispute.businessId },
    });

    if (!business) {
      throw new NotFoundException('Business not found');
    }

    if (dto.resolution === 'release_creator') {
      if (
        payment.escrowStatus !== 'disputed' &&
        payment.escrowStatus !== 'held'
      ) {
        throw new BadRequestException('Payment cannot be released.');
      }

      payment.escrowStatus = 'held';
      payment.status = 'pending';
      await this.paymentsRepository.save(payment);

      await this.escrowPaymentsService.releasePaymentForCampaign(
        business,
        campaign.id,
        payment.id,
      );
    } else if (dto.resolution === 'refund_brand') {
      await this.virtualAccountsService.processDisputeRefundForBusiness(
        business,
        dispute,
        payment,
      );

      payment.escrowStatus = 'refunded';
      payment.status = 'refunded';
      payment.releasedAt = new Date();
      await this.paymentsRepository.save(payment);
      campaign.status = 'completed';
      await this.campaignsRepository.save(campaign);
    } else {
      payment.escrowStatus = 'held';
      payment.status = 'pending';
      await this.paymentsRepository.save(payment);
    }

    dispute.status = 'resolved';
    dispute.resolution = dto.resolution;
    dispute.adminNotes = dto.adminNotes?.trim() || null;
    dispute.resolvedAt = new Date();

    const savedDispute = await this.disputesRepository.save(dispute);

    const refreshedPayment = await this.paymentsRepository.findOne({
      where: { id: payment.id },
    });

    await this.notificationsService.notifyPaymentDisputeResolved(
      dispute.creatorId,
      'Dispute resolved',
      this.buildResolutionMessage(
        dto.resolution,
        business.companyName,
        campaign.title,
      ),
      this.buildDisputeNotificationData(
        savedDispute,
        campaign,
        business,
        refreshedPayment ?? payment,
      ),
    );

    this.notificationsGateway.emitPaymentDisputeToBusiness(business.id, {
      type: 'payment_dispute_resolved',
      disputeId: savedDispute.id,
      paymentId: payment.id,
      campaignId: campaign.id,
      campaignTitle: campaign.title,
      resolution: dto.resolution,
      amount: payment.amount,
      currency: payment.currency,
    });

    await this.notificationsService.notifyBusinessPaymentDisputeResolved(
      business.id,
      'Dispute resolved',
      this.buildBusinessResolutionMessage(
        dto.resolution,
        campaign.title,
        payment.amount,
      ),
      {
        disputeId: savedDispute.id,
        paymentId: payment.id,
        campaignId: campaign.id,
        campaignTitle: campaign.title,
        resolution: dto.resolution,
        amount: payment.amount,
        currency: payment.currency,
      },
    );

    this.logger.log(
      `Dispute ${savedDispute.id} resolved with ${dto.resolution}`,
    );

    return this.toView(
      savedDispute,
      campaign,
      business,
      refreshedPayment ?? payment,
    );
  }

  private async mapDisputes(disputes: PaymentDispute[]): Promise<DisputeView[]> {
    if (!disputes.length) return [];

    const campaignIds = [...new Set(disputes.map((item) => item.campaignId))];
    const businessIds = [...new Set(disputes.map((item) => item.businessId))];
    const paymentIds = [...new Set(disputes.map((item) => item.paymentId))];
    const creatorIds = [...new Set(disputes.map((item) => item.creatorId))];

    const [campaigns, businesses, payments, creators] = await Promise.all([
      this.campaignsRepository.find({ where: { id: In(campaignIds) } }),
      this.businessesRepository.find({ where: { id: In(businessIds) } }),
      this.paymentsRepository.find({ where: { id: In(paymentIds) } }),
      this.creatorsRepository.find({ where: { id: In(creatorIds) } }),
    ]);

    const campaignMap = new Map(campaigns.map((item) => [item.id, item]));
    const businessMap = new Map(businesses.map((item) => [item.id, item]));
    const paymentMap = new Map(payments.map((item) => [item.id, item]));
    const creatorMap = new Map(creators.map((item) => [item.id, item]));

    return disputes
      .map((dispute) => {
        const campaign = campaignMap.get(dispute.campaignId);
        const business = businessMap.get(dispute.businessId);
        const payment = paymentMap.get(dispute.paymentId);

        if (!campaign || !business || !payment) {
          return null;
        }

        return this.toView(
          dispute,
          campaign,
          business,
          payment,
          creatorMap.get(dispute.creatorId),
        );
      })
      .filter((item): item is DisputeView => item !== null);
  }

  private buildResolutionMessage(
    resolution: ResolveDisputeDto['resolution'],
    companyName: string,
    campaignTitle: string,
  ): string {
    if (resolution === 'release_creator') {
      return `InfluenceHub resolved your dispute with ${companyName} for "${campaignTitle}" in your favor. Payment has been released.`;
    }

    if (resolution === 'refund_brand') {
      return `InfluenceHub resolved your dispute with ${companyName} for "${campaignTitle}". The escrow payment was refunded to the brand.`;
    }

    return `InfluenceHub closed your dispute with ${companyName} for "${campaignTitle}". The payment remains in escrow for the brand to review.`;
  }

  private buildBusinessResolutionMessage(
    resolution: ResolveDisputeDto['resolution'],
    campaignTitle: string,
    amount: string,
  ): string {
    const formattedAmount = this.formatNgn(Number(amount));

    if (resolution === 'release_creator') {
      return `InfluenceHub resolved the dispute for "${campaignTitle}". The ${formattedAmount} escrow payment was released to the creator.`;
    }

    if (resolution === 'refund_brand') {
      return `InfluenceHub resolved the dispute for "${campaignTitle}" in your favor. The ${formattedAmount} escrow payment was refunded.`;
    }

    return `InfluenceHub closed the dispute for "${campaignTitle}". The ${formattedAmount} payment remains in escrow.`;
  }

  private buildDisputeNotificationData(
    dispute: PaymentDispute,
    campaign: Campaign,
    business: Business,
    payment: VirtualAccountPayment,
  ) {
    return {
      disputeId: dispute.id,
      paymentId: payment.id,
      campaignId: campaign.id,
      campaignTitle: campaign.title,
      companyName: business.companyName,
      amount: payment.amount,
      currency: payment.currency,
      reason: dispute.reason,
      openedBy: dispute.openedBy,
      resolution: dispute.resolution,
    };
  }

  private async getHeldPayment(paymentId: string): Promise<VirtualAccountPayment> {
    const payment = await this.paymentsRepository.findOne({
      where: { id: paymentId },
    });

    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    if (payment.escrowStatus !== 'held') {
      throw new BadRequestException(
        'Only held escrow payments can be disputed.',
      );
    }

    return payment;
  }

  private async assertNoOpenDispute(paymentId: string): Promise<void> {
    const existing = await this.disputesRepository.findOne({
      where: { paymentId, status: In(['open', 'under_review']) },
    });

    if (existing) {
      throw new ConflictException(
        'A dispute is already open for this payment.',
      );
    }
  }

  private async requireAcceptedInterest(
    campaignId: string,
    creatorId: string,
  ): Promise<CampaignInterest> {
    const interest = await this.interestsRepository.findOne({
      where: { campaignId, creatorId, status: 'accepted' },
    });

    if (!interest) {
      throw new BadRequestException(
        'The creator must be an accepted collaborator on this campaign.',
      );
    }

    return interest;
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
    dispute: PaymentDispute,
    campaign: Campaign,
    business: Business,
    payment: VirtualAccountPayment,
    creator?: Creator,
  ): DisputeView {
    return {
      id: dispute.id,
      paymentId: dispute.paymentId,
      campaignId: dispute.campaignId,
      campaignTitle: campaign.title,
      businessId: dispute.businessId,
      companyName: business.companyName,
      creatorId: dispute.creatorId,
      creatorHandle: creator
        ? resolveCreatorHandle(creator.firstName, creator.handle)
        : null,
      openedBy: dispute.openedBy,
      reason: dispute.reason,
      description: dispute.description,
      status: dispute.status,
      resolution: dispute.resolution,
      adminNotes: dispute.adminNotes,
      paymentAmount: payment.amount,
      paymentCurrency: payment.currency,
      paymentEscrowStatus: payment.escrowStatus,
      resolvedAt: dispute.resolvedAt?.toISOString() ?? null,
      createdAt: dispute.createdAt.toISOString(),
      updatedAt: dispute.updatedAt.toISOString(),
    };
  }

  private formatNgn(value: number): string {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: 'NGN',
    }).format(value);
  }
}
