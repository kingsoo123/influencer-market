import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Business } from '../businesses/entities/business.entity';
import { Campaign } from '../businesses/entities/campaign.entity';
import { Creator } from '../creators/entities/creator.entity';
import { NotificationsService } from './notifications.service';

@Injectable()
export class CampaignNotificationsService {
  private readonly logger = new Logger(CampaignNotificationsService.name);

  constructor(
    @InjectRepository(Creator)
    private readonly creatorsRepository: Repository<Creator>,
    private readonly notificationsService: NotificationsService,
  ) {}

  async notifyMatchingCreators(campaign: Campaign, business: Business) {
    if (campaign.status !== 'active') {
      return { notifiedCount: 0 };
    }

    const campaignNiches = campaign.niches ?? [];
    if (campaignNiches.length === 0) {
      return { notifiedCount: 0 };
    }

    const creators = await this.creatorsRepository.find();
    const matchingCreators = creators.filter((creator) =>
      this.creatorMatchesCampaign(creator, campaignNiches),
    );

    let notifiedCount = 0;

    for (const creator of matchingCreators) {
      try {
        const overlap = this.getNicheOverlap(
          creator.niches ?? [],
          campaignNiches,
        );
        const title = 'New campaign opportunity';
        const message = `${business.companyName} launched "${campaign.title}" matching your ${overlap.join(', ')} niche.`;

        await this.notificationsService.notifyCampaignOpportunity(
          creator.id,
          title,
          message,
          {
            campaignId: campaign.id,
            campaignTitle: campaign.title,
            companyName: business.companyName,
            budget: campaign.budget,
            currency: campaign.currency,
            niches: overlap,
            objective: campaign.objective,
          },
        );

        notifiedCount += 1;
      } catch (error) {
        this.logger.warn(
          `Failed to notify creator ${creator.id}: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
      }
    }

    return { notifiedCount };
  }

  private creatorMatchesCampaign(
    creator: Creator,
    campaignNiches: string[],
  ): boolean {
    if (creator.preferences?.campaignAlerts === false) {
      return false;
    }

    return this.getNicheOverlap(creator.niches ?? [], campaignNiches).length > 0;
  }

  private getNicheOverlap(creatorNiches: string[], campaignNiches: string[]) {
    const campaignMap = new Map<string, string>();

    for (const niche of campaignNiches) {
      const value = niche.trim();
      if (!value) continue;
      campaignMap.set(value.toLowerCase(), value);
    }

    const overlap: string[] = [];
    const seen = new Set<string>();

    for (const niche of creatorNiches) {
      const label = campaignMap.get(niche.trim().toLowerCase());
      if (!label || seen.has(label.toLowerCase())) continue;
      seen.add(label.toLowerCase());
      overlap.push(label);
    }

    return overlap;
  }
}
