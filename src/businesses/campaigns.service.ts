import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { CampaignNotificationsService } from '../notifications/campaign-notifications.service';
import { CampaignInterestsService } from './campaign-interests.service';
import type { CampaignInterestResponse } from './campaign-interests.service';
import { CampaignSavesService } from './campaign-saves.service';
import { Creator } from '../creators/entities/creator.entity';
import { CreateCampaignDto } from './dto/create-campaign.dto';
import type {
  CreatorCampaignSort,
  ListCreatorCampaignsDto,
} from './dto/list-creator-campaigns.dto';
import { Business } from './entities/business.entity';
import { Campaign } from './entities/campaign.entity';
import type {
  CampaignObjective,
  CampaignPlatform,
  CampaignStatus,
} from './types/campaign.types';
import {
  creatorMatchesCampaignNiches,
  scoreCampaignForCreator,
} from './utils/campaign-recommendation.util';

export type CampaignResponse = {
  id: string;
  title: string;
  objective: string;
  brief: string;
  budget: number;
  currency: string;
  platforms: CampaignPlatform[];
  niches: string[];
  deliverables: string | null;
  startDate: string | null;
  endDate: string | null;
  status: CampaignStatus;
  createdAt: string;
  updatedAt: string;
};

export type BusinessCampaignResponse = CampaignResponse & {
  interestCount: number;
  acceptedCount: number;
};

export type CreatorCampaignResponse = CampaignResponse & {
  companyName: string;
};

export type CreatorCampaignListItem = CreatorCampaignResponse & {
  interest: CampaignInterestResponse | null;
  saved: boolean;
  recommendationScore: number;
  matchingNiches: string[];
  matchingPlatforms: CampaignPlatform[];
};

export type CreatorCampaignListResponse = {
  campaigns: CreatorCampaignListItem[];
  recommended: CreatorCampaignListItem[];
};

@Injectable()
export class CampaignsService {
  constructor(
    @InjectRepository(Campaign)
    private readonly campaignsRepository: Repository<Campaign>,
    @InjectRepository(Business)
    private readonly businessesRepository: Repository<Business>,
    private readonly campaignNotificationsService: CampaignNotificationsService,
    private readonly campaignInterestsService: CampaignInterestsService,
    private readonly campaignSavesService: CampaignSavesService,
  ) {}

  async create(
    business: Business,
    dto: CreateCampaignDto,
  ): Promise<CampaignResponse> {
    const campaign = this.campaignsRepository.create({
      businessId: business.id,
      title: dto.title.trim(),
      objective: dto.objective,
      brief: dto.brief.trim(),
      budget: dto.budget,
      currency: 'USD',
      platforms: this.normalizePlatforms(dto.platforms),
      niches: this.normalizeNiches(dto.niches),
      deliverables: dto.deliverables?.trim() || null,
      startDate: dto.startDate ?? null,
      endDate: dto.endDate ?? null,
      status: dto.status ?? 'active',
    });

    const saved = await this.campaignsRepository.save(campaign);
    await this.campaignNotificationsService.notifyMatchingCreators(
      saved,
      business,
    );
    return this.toResponse(saved);
  }

  async listForBusiness(businessId: string): Promise<BusinessCampaignResponse[]> {
    const campaigns = await this.campaignsRepository.find({
      where: { businessId },
      order: { createdAt: 'DESC' },
    });

    const counts = await this.campaignInterestsService.countByCampaignIds(
      campaigns.map((campaign) => campaign.id),
    );
    const acceptedCounts =
      await this.campaignInterestsService.countAcceptedByCampaignIds(
        campaigns.map((campaign) => campaign.id),
      );

    return campaigns.map((campaign) => ({
      ...this.toResponse(campaign),
      interestCount: counts[campaign.id] ?? 0,
      acceptedCount: acceptedCounts[campaign.id] ?? 0,
    }));
  }

  async getForBusiness(
    businessId: string,
    campaignId: string,
  ): Promise<BusinessCampaignResponse> {
    const campaign = await this.campaignsRepository.findOne({
      where: { id: campaignId },
    });

    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }

    if (campaign.businessId !== businessId) {
      throw new ForbiddenException('You do not have access to this campaign');
    }

    const interestCount = (
      await this.campaignInterestsService.countByCampaignIds([campaign.id])
    )[campaign.id] ?? 0;
    const acceptedCount = (
      await this.campaignInterestsService.countAcceptedByCampaignIds([campaign.id])
    )[campaign.id] ?? 0;

    return {
      ...this.toResponse(campaign),
      interestCount,
      acceptedCount,
    };
  }

  async listForCreator(
    creator: Creator,
    filters: ListCreatorCampaignsDto = {},
  ): Promise<CreatorCampaignListResponse> {
    const campaigns = await this.campaignsRepository.find({
      where: { status: 'active' },
      order: { createdAt: 'DESC' },
    });

    const matched = campaigns.filter((campaign) =>
      creatorMatchesCampaignNiches(creator, campaign.niches),
    );

    if (matched.length === 0) {
      return { campaigns: [], recommended: [] };
    }

    const businesses = await this.businessesRepository.find({
      where: { id: In(matched.map((campaign) => campaign.businessId)) },
    });
    const businessMap = new Map(
      businesses.map((business) => [business.id, business]),
    );

    const campaignIds = matched.map((campaign) => campaign.id);
    const [interestMap, savedMap] = await Promise.all([
      this.campaignInterestsService.getInterestMapForCreator(
        creator.id,
        campaignIds,
      ),
      this.campaignSavesService.getSavedMapForCreator(creator.id, campaignIds),
    ]);

    let items: CreatorCampaignListItem[] = matched.flatMap((campaign) => {
      const business = businessMap.get(campaign.businessId);
      if (!business) return [];

      const interest = interestMap[campaign.id] ?? null;
      const recommendation = scoreCampaignForCreator(creator, campaign, {
        hasInterest: Boolean(interest),
      });

      return [
        {
          ...this.toResponse(campaign),
          companyName: business.companyName,
          interest,
          saved: Boolean(savedMap[campaign.id]),
          recommendationScore: recommendation.score,
          matchingNiches: recommendation.matchingNiches,
          matchingPlatforms: recommendation.matchingPlatforms,
        },
      ];
    });

    items = this.applyCreatorCampaignFilters(items, filters);
    items = this.sortCreatorCampaigns(items, filters.sort ?? 'recommended');

    const recommended = [...items]
      .filter((item) => !item.interest)
      .sort((a, b) => b.recommendationScore - a.recommendationScore)
      .slice(0, 3);

    return {
      campaigns: items,
      recommended,
    };
  }

  async getForCreator(
    creator: Creator,
    campaignId: string,
  ): Promise<CreatorCampaignResponse> {
    const campaign = await this.campaignsRepository.findOne({
      where: { id: campaignId },
    });

    if (!campaign || campaign.status !== 'active') {
      throw new NotFoundException('Campaign not found');
    }

    if (!creatorMatchesCampaignNiches(creator, campaign.niches)) {
      throw new ForbiddenException('This campaign is not available for your profile');
    }

    const business = await this.businessesRepository.findOne({
      where: { id: campaign.businessId },
    });

    if (!business) {
      throw new NotFoundException('Campaign not found');
    }

    return {
      ...this.toResponse(campaign),
      companyName: business.companyName,
    };
  }

  countActiveForBusiness(businessId: string): Promise<number> {
    return this.campaignsRepository.count({
      where: { businessId, status: 'active' },
    });
  }

  private applyCreatorCampaignFilters(
    items: CreatorCampaignListItem[],
    filters: ListCreatorCampaignsDto,
  ): CreatorCampaignListItem[] {
    let result = items;

    if (filters.saved) {
      result = result.filter((item) => item.saved);
    }

    if (filters.platform) {
      result = result.filter((item) => item.platforms.includes(filters.platform!));
    }

    if (filters.objective) {
      result = result.filter((item) => item.objective === filters.objective);
    }

    if (filters.minBudget !== undefined) {
      result = result.filter((item) => item.budget >= filters.minBudget!);
    }

    if (filters.maxBudget !== undefined) {
      result = result.filter((item) => item.budget <= filters.maxBudget!);
    }

    const query = filters.q?.trim().toLowerCase();
    if (query) {
      result = result.filter((item) => {
        const haystack = [
          item.title,
          item.brief,
          item.companyName,
          ...item.niches,
          ...item.platforms,
        ]
          .join(' ')
          .toLowerCase();

        return haystack.includes(query);
      });
    }

    return result;
  }

  private sortCreatorCampaigns(
    items: CreatorCampaignListItem[],
    sort: CreatorCampaignSort,
  ): CreatorCampaignListItem[] {
    const sorted = [...items];

    switch (sort) {
      case 'newest':
        return sorted.sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        );
      case 'budget_high':
        return sorted.sort((a, b) => b.budget - a.budget);
      case 'budget_low':
        return sorted.sort((a, b) => a.budget - b.budget);
      case 'ending_soon':
        return sorted.sort((a, b) => {
          const aEnd = a.endDate ? new Date(a.endDate).getTime() : Number.MAX_SAFE_INTEGER;
          const bEnd = b.endDate ? new Date(b.endDate).getTime() : Number.MAX_SAFE_INTEGER;
          return aEnd - bEnd;
        });
      case 'recommended':
      default:
        return sorted.sort(
          (a, b) => b.recommendationScore - a.recommendationScore,
        );
    }
  }

  private normalizePlatforms(platforms: CampaignPlatform[]): CampaignPlatform[] {
    return [...new Set(platforms.map((platform) => platform.trim()))] as CampaignPlatform[];
  }

  private normalizeNiches(niches: string[]): string[] {
    const seen = new Set<string>();
    const normalized: string[] = [];

    for (const niche of niches) {
      const value = niche.trim();
      if (!value) continue;
      const key = value.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      normalized.push(value);
    }

    return normalized.slice(0, 5);
  }

  private toResponse(campaign: Campaign): CampaignResponse {
    return {
      id: campaign.id,
      title: campaign.title,
      objective: campaign.objective,
      brief: campaign.brief,
      budget: campaign.budget,
      currency: campaign.currency,
      platforms: campaign.platforms,
      niches: campaign.niches,
      deliverables: campaign.deliverables,
      startDate: campaign.startDate,
      endDate: campaign.endDate,
      status: campaign.status,
      createdAt: campaign.createdAt.toISOString(),
      updatedAt: campaign.updatedAt.toISOString(),
    };
  }
}
