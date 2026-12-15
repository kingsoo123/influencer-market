import { Creator } from '../../creators/entities/creator.entity';
import { Campaign } from '../entities/campaign.entity';
import type { CampaignPlatform } from '../types/campaign.types';

export function getNicheOverlap(
  creatorNiches: string[],
  campaignNiches: string[],
): string[] {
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

export function creatorMatchesCampaignNiches(
  creator: Creator,
  campaignNiches: string[],
): boolean {
  return getNicheOverlap(creator.niches ?? [], campaignNiches).length > 0;
}

export function getCreatorConnectedPlatforms(creator: Creator): CampaignPlatform[] {
  const platforms: CampaignPlatform[] = [];

  for (const [platform, account] of Object.entries(creator.socialAccounts ?? {})) {
    if (!account?.connected) continue;
    platforms.push(platform as CampaignPlatform);
  }

  return platforms;
}

export function getPlatformOverlap(
  campaignPlatforms: CampaignPlatform[],
  connectedPlatforms: CampaignPlatform[],
): CampaignPlatform[] {
  const connected = new Set(connectedPlatforms);
  return campaignPlatforms.filter((platform) => connected.has(platform));
}

export type CampaignRecommendation = {
  score: number;
  matchingNiches: string[];
  matchingPlatforms: CampaignPlatform[];
};

export function scoreCampaignForCreator(
  creator: Creator,
  campaign: Campaign,
  options?: { hasInterest?: boolean },
): CampaignRecommendation {
  const matchingNiches = getNicheOverlap(creator.niches ?? [], campaign.niches ?? []);
  const connectedPlatforms = getCreatorConnectedPlatforms(creator);
  const matchingPlatforms = getPlatformOverlap(
    campaign.platforms ?? [],
    connectedPlatforms,
  );

  let score = 0;
  score += matchingNiches.length * 25;
  score += matchingPlatforms.length * 20;

  const createdAt = campaign.createdAt.getTime();
  const ageDays = (Date.now() - createdAt) / (1000 * 60 * 60 * 24);
  if (ageDays <= 7) {
    score += 30;
  } else if (ageDays <= 30) {
    score += 15;
  }

  score += Math.min(20, Math.round(campaign.budget / 250));

  if (!options?.hasInterest) {
    score += 10;
  }

  if (campaign.endDate) {
    const daysUntilEnd =
      (new Date(campaign.endDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
    if (daysUntilEnd > 0 && daysUntilEnd <= 14) {
      score += 10;
    }
  }

  return {
    score,
    matchingNiches,
    matchingPlatforms,
  };
}
