import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Creator } from '../creators/entities/creator.entity';
import { resolveCreatorHandle, normalizeProfileImageUrl } from '../creators/utils/creator-handle.util';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { CampaignPaymentInstructionsService } from '../payments/campaign-payment-instructions.service';
import { ExpressCampaignInterestDto } from './dto/express-campaign-interest.dto';
import { Business } from './entities/business.entity';
import { CampaignInterest } from './entities/campaign-interest.entity';
import { Campaign } from './entities/campaign.entity';

export type CampaignInterestResponse = {
  id: string;
  proposal: string;
  message: string | null;
  status: 'pending' | 'withdrawn' | 'accepted';
  createdAt: string;
};

export type BusinessCampaignInterestResponse = {
  id: string;
  creatorId: string;
  handle: string;
  niches: string[];
  proposal: string;
  message: string | null;
  status: 'pending' | 'withdrawn' | 'accepted';
  createdAt: string;
  profileImageUrl: string | null;
  followersTotal: number;
  verified: boolean;
};

@Injectable()
export class CampaignInterestsService {
  constructor(
    @InjectRepository(CampaignInterest)
    private readonly interestsRepository: Repository<CampaignInterest>,
    @InjectRepository(Campaign)
    private readonly campaignsRepository: Repository<Campaign>,
    @InjectRepository(Creator)
    private readonly creatorsRepository: Repository<Creator>,
    private readonly notificationsGateway: NotificationsGateway,
    private readonly notificationsService: NotificationsService,
    private readonly campaignPaymentInstructionsService: CampaignPaymentInstructionsService,
  ) {}

  async getForCreator(
    creator: Creator,
    campaignId: string,
  ): Promise<CampaignInterestResponse | null> {
    await this.assertCreatorCanAccessCampaign(creator, campaignId);

    const interest = await this.interestsRepository.findOne({
      where: [
        { campaignId, creatorId: creator.id, status: 'pending' },
        { campaignId, creatorId: creator.id, status: 'accepted' },
      ],
    });

    return interest ? this.toResponse(interest) : null;
  }

  async getInterestMapForCreator(
    creatorId: string,
    campaignIds: string[],
  ): Promise<Record<string, CampaignInterestResponse>> {
    if (campaignIds.length === 0) {
      return {};
    }

    const interests = await this.interestsRepository.find({
      where: {
        creatorId,
        campaignId: In(campaignIds),
        status: In(['pending', 'accepted']),
      },
    });

    const map: Record<string, CampaignInterestResponse> = {};
    for (const interest of interests) {
      map[interest.campaignId] = this.toResponse(interest);
    }

    return map;
  }

  /** @deprecated Use getInterestMapForCreator */
  async getPendingMapForCreator(
    creatorId: string,
    campaignIds: string[],
  ): Promise<Record<string, CampaignInterestResponse>> {
    return this.getInterestMapForCreator(creatorId, campaignIds);
  }

  async express(
    creator: Creator,
    campaignId: string,
    dto: ExpressCampaignInterestDto,
  ): Promise<CampaignInterestResponse> {
    const campaign = await this.assertCreatorCanAccessCampaign(creator, campaignId);

    const existing = await this.interestsRepository.findOne({
      where: { campaignId, creatorId: creator.id },
    });

    if (existing?.status === 'accepted') {
      throw new ConflictException(
        'You have already been accepted for this campaign',
      );
    }

    if (existing?.status === 'pending') {
      throw new ConflictException(
        'You have already expressed interest in this campaign',
      );
    }

    const proposal = dto.proposal.trim();
    const message = dto.message?.trim() || null;

    if (existing) {
      existing.proposal = proposal;
      existing.message = message;
      existing.status = 'pending';
      const saved = await this.interestsRepository.save(existing);
      await this.notifyBusinessOfInterest(campaign, creator, saved);
      return this.toResponse(saved);
    }

    const interest = this.interestsRepository.create({
      campaignId,
      creatorId: creator.id,
      proposal,
      message,
      status: 'pending',
    });

    const saved = await this.interestsRepository.save(interest);
    await this.notifyBusinessOfInterest(campaign, creator, saved);
    return this.toResponse(saved);
  }

  async acceptForBusiness(
    business: Business,
    campaignId: string,
    interestId: string,
  ): Promise<BusinessCampaignInterestResponse> {
    const campaign = await this.campaignsRepository.findOne({
      where: { id: campaignId },
    });

    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }

    if (campaign.businessId !== business.id) {
      throw new ForbiddenException('You do not have access to this campaign');
    }

    const interest = await this.interestsRepository.findOne({
      where: { id: interestId, campaignId },
    });

    if (!interest) {
      throw new NotFoundException('Interest not found');
    }

    if (interest.status === 'accepted') {
      throw new ConflictException('This creator has already been accepted');
    }

    if (interest.status !== 'pending') {
      throw new BadRequestException('Only pending interest can be accepted');
    }

    interest.status = 'accepted';
    const saved = await this.interestsRepository.save(interest);

    const creator = await this.creatorsRepository.findOne({
      where: { id: interest.creatorId },
    });

    if (!creator) {
      throw new NotFoundException('Creator not found');
    }

    const response = this.mapToBusinessInterestResponse(saved, creator);

    await this.notificationsService.notifyCampaignAccepted(
      creator.id,
      'You were accepted!',
      `${business.companyName} accepted your interest in "${campaign.title}".`,
      {
        campaignId: campaign.id,
        campaignTitle: campaign.title,
        companyName: business.companyName,
        interest: this.toResponse(saved),
      },
    );

    await this.campaignPaymentInstructionsService.ensureIntentForAcceptedInterest(
      campaign,
      business,
      saved,
    );

    return response;
  }

  async unacceptForBusiness(
    business: Business,
    campaignId: string,
    interestId: string,
  ): Promise<BusinessCampaignInterestResponse> {
    const campaign = await this.campaignsRepository.findOne({
      where: { id: campaignId },
    });

    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }

    if (campaign.businessId !== business.id) {
      throw new ForbiddenException('You do not have access to this campaign');
    }

    const interest = await this.interestsRepository.findOne({
      where: { id: interestId, campaignId },
    });

    if (!interest) {
      throw new NotFoundException('Interest not found');
    }

    if (interest.status !== 'accepted') {
      throw new BadRequestException('Only accepted interest can be unaccepted');
    }

    interest.status = 'pending';
    const saved = await this.interestsRepository.save(interest);

    const creator = await this.creatorsRepository.findOne({
      where: { id: interest.creatorId },
    });

    if (!creator) {
      throw new NotFoundException('Creator not found');
    }

    const response = this.mapToBusinessInterestResponse(saved, creator);

    await this.notificationsService.notifyCampaignUnaccepted(
      creator.id,
      'Collaboration update',
      `${business.companyName} moved your application for "${campaign.title}" back to review.`,
      {
        campaignId: campaign.id,
        campaignTitle: campaign.title,
        companyName: business.companyName,
        interest: this.toResponse(saved),
      },
    );

    await this.campaignPaymentInstructionsService.cancelIntentForInterest(
      saved.id,
    );

    return response;
  }

  async withdraw(creator: Creator, campaignId: string) {
    const interest = await this.interestsRepository.findOne({
      where: { campaignId, creatorId: creator.id, status: 'pending' },
    });

    if (!interest) {
      throw new NotFoundException('No active interest found for this campaign');
    }

    interest.status = 'withdrawn';
    await this.interestsRepository.save(interest);

    return { message: 'Interest withdrawn successfully' };
  }

  async listForBusiness(
    business: Business,
    campaignId: string,
  ): Promise<BusinessCampaignInterestResponse[]> {
    const campaign = await this.campaignsRepository.findOne({
      where: { id: campaignId },
    });

    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }

    if (campaign.businessId !== business.id) {
      throw new ForbiddenException('You do not have access to this campaign');
    }

    const interests = await this.interestsRepository.find({
      where: { campaignId, status: In(['pending', 'accepted']) },
      order: { createdAt: 'DESC' },
    });

    if (interests.length === 0) {
      return [];
    }

    const creatorIds = interests.map((interest) => interest.creatorId);
    const creators = await this.creatorsRepository.find({
      where: { id: In(creatorIds) },
    });
    const creatorMap = new Map(creators.map((c) => [c.id, c]));

    return interests.flatMap((interest) => {
      const creator = creatorMap.get(interest.creatorId);
      if (!creator) return [];

      return [this.mapToBusinessInterestResponse(interest, creator)];
    });
  }

  async countByCampaignIds(
    campaignIds: string[],
  ): Promise<Record<string, number>> {
    if (campaignIds.length === 0) {
      return {};
    }

    const rows = await this.interestsRepository
      .createQueryBuilder('interest')
      .select('interest.campaignId', 'campaignId')
      .addSelect('COUNT(*)', 'count')
      .where('interest.campaignId IN (:...campaignIds)', { campaignIds })
      .andWhere('interest.status = :status', { status: 'pending' })
      .groupBy('interest.campaignId')
      .getRawMany<{ campaignId: string; count: string }>();

    const counts: Record<string, number> = {};
    for (const row of rows) {
      counts[row.campaignId] = Number.parseInt(row.count, 10) || 0;
    }

    return counts;
  }

  async countAcceptedByCampaignIds(
    campaignIds: string[],
  ): Promise<Record<string, number>> {
    if (campaignIds.length === 0) {
      return {};
    }

    const rows = await this.interestsRepository
      .createQueryBuilder('interest')
      .select('interest.campaignId', 'campaignId')
      .addSelect('COUNT(*)', 'count')
      .where('interest.campaignId IN (:...campaignIds)', { campaignIds })
      .andWhere('interest.status = :status', { status: 'accepted' })
      .groupBy('interest.campaignId')
      .getRawMany<{ campaignId: string; count: string }>();

    const counts: Record<string, number> = {};
    for (const row of rows) {
      counts[row.campaignId] = Number.parseInt(row.count, 10) || 0;
    }

    return counts;
  }

  private async notifyBusinessOfInterest(
    campaign: Campaign,
    creator: Creator,
    interest: CampaignInterest,
  ) {
    const interestCount = (
      await this.countByCampaignIds([campaign.id])
    )[campaign.id] ?? 0;

    const interestResponse = this.mapToBusinessInterestResponse(
      interest,
      creator,
    );

    const socketEvent = {
      type: 'campaign_interest' as const,
      campaignId: campaign.id,
      campaignTitle: campaign.title,
      interestCount,
      interest: interestResponse,
    };

    this.notificationsGateway.emitCampaignInterestToBusiness(
      campaign.businessId,
      socketEvent,
    );

    const handle = interestResponse.handle;
    await this.notificationsService.notifyBusinessCampaignInterest(
      campaign.businessId,
      'New creator interest',
      `${handle} expressed interest in "${campaign.title}".`,
      {
        campaignId: campaign.id,
        campaignTitle: campaign.title,
        interestCount,
        interest: interestResponse,
      },
    );
  }

  private mapToBusinessInterestResponse(
    interest: CampaignInterest,
    creator: Creator,
  ): BusinessCampaignInterestResponse {
    const handle = resolveCreatorHandle(creator.firstName, creator.handle);

    return {
      id: interest.id,
      creatorId: creator.id,
      handle: `@${handle}`,
      niches: creator.niches ?? [],
      proposal: interest.proposal,
      message: interest.message,
      status: interest.status,
      createdAt: interest.createdAt.toISOString(),
      profileImageUrl: this.getCreatorProfileImage(creator),
      followersTotal: this.getCreatorFollowersTotal(creator),
      verified: creator.verified,
    };
  }

  private getCreatorProfileImage(creator: Creator): string | null {
    if (creator.profileImageUrl) {
      return normalizeProfileImageUrl(creator.profileImageUrl);
    }

    for (const account of Object.values(creator.socialAccounts ?? {})) {
      if (account?.connected && account.avatarUrl) {
        return account.avatarUrl;
      }
    }

    return null;
  }

  private getCreatorFollowersTotal(creator: Creator): number {
    return Object.values(creator.socialAccounts ?? {}).reduce((sum, account) => {
      if (!account?.connected) return sum;
      return sum + (account.followersCount ?? 0);
    }, 0);
  }

  private async assertCreatorCanAccessCampaign(
    creator: Creator,
    campaignId: string,
  ): Promise<Campaign> {
    const campaign = await this.campaignsRepository.findOne({
      where: { id: campaignId },
    });

    if (!campaign || campaign.status !== 'active') {
      throw new NotFoundException('Campaign not found');
    }

    if (!this.creatorMatchesCampaignNiches(creator, campaign.niches)) {
      throw new ForbiddenException(
        'This campaign is not available for your profile',
      );
    }

    return campaign;
  }

  private creatorMatchesCampaignNiches(
    creator: Creator,
    campaignNiches: string[],
  ): boolean {
    const campaignMap = new Map<string, string>();

    for (const niche of campaignNiches) {
      const value = niche.trim();
      if (!value) continue;
      campaignMap.set(value.toLowerCase(), value);
    }

    for (const niche of creator.niches ?? []) {
      if (campaignMap.has(niche.trim().toLowerCase())) {
        return true;
      }
    }

    return false;
  }

  private toResponse(interest: CampaignInterest): CampaignInterestResponse {
    return {
      id: interest.id,
      proposal: interest.proposal,
      message: interest.message,
      status: interest.status,
      createdAt: interest.createdAt.toISOString(),
    };
  }
}
