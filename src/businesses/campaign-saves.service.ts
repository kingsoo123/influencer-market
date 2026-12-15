import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Creator } from '../creators/entities/creator.entity';
import { CampaignSave } from './entities/campaign-save.entity';
import { Campaign } from './entities/campaign.entity';
import { creatorMatchesCampaignNiches } from './utils/campaign-recommendation.util';

@Injectable()
export class CampaignSavesService {
  constructor(
    @InjectRepository(CampaignSave)
    private readonly savesRepository: Repository<CampaignSave>,
    @InjectRepository(Campaign)
    private readonly campaignsRepository: Repository<Campaign>,
  ) {}

  async save(creator: Creator, campaignId: string): Promise<{ saved: true }> {
    await this.assertCreatorCanAccessCampaign(creator, campaignId);

    const existing = await this.savesRepository.findOne({
      where: { campaignId, creatorId: creator.id },
    });

    if (existing) {
      throw new ConflictException('Campaign is already saved');
    }

    const record = this.savesRepository.create({
      campaignId,
      creatorId: creator.id,
    });

    await this.savesRepository.save(record);
    return { saved: true };
  }

  async unsave(creator: Creator, campaignId: string): Promise<{ saved: false }> {
    await this.assertCreatorCanAccessCampaign(creator, campaignId);

    const existing = await this.savesRepository.findOne({
      where: { campaignId, creatorId: creator.id },
    });

    if (!existing) {
      throw new NotFoundException('Saved campaign not found');
    }

    await this.savesRepository.remove(existing);
    return { saved: false };
  }

  async isSaved(creatorId: string, campaignId: string): Promise<boolean> {
    const existing = await this.savesRepository.findOne({
      where: { campaignId, creatorId },
    });

    return Boolean(existing);
  }

  async getSavedMapForCreator(
    creatorId: string,
    campaignIds: string[],
  ): Promise<Record<string, boolean>> {
    if (campaignIds.length === 0) {
      return {};
    }

    const saves = await this.savesRepository.find({
      where: {
        creatorId,
        campaignId: In(campaignIds),
      },
    });

    const map: Record<string, boolean> = {};
    for (const save of saves) {
      map[save.campaignId] = true;
    }

    return map;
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

    if (!creatorMatchesCampaignNiches(creator, campaign.niches)) {
      throw new ForbiddenException(
        'This campaign is not available for your profile',
      );
    }

    return campaign;
  }
}
