export type CampaignObjective =
  | 'brand_awareness'
  | 'product_launch'
  | 'content_creation'
  | 'engagement'
  | 'ugc';

export type CampaignStatus = 'draft' | 'active' | 'paused' | 'completed';

export type CampaignPlatform =
  | 'instagram'
  | 'youtube'
  | 'tiktok'
  | 'twitter'
  | 'linkedin';

export const CAMPAIGN_OBJECTIVES: {
  value: CampaignObjective;
  label: string;
}[] = [
  { value: 'brand_awareness', label: 'Brand awareness' },
  { value: 'product_launch', label: 'Product launch' },
  { value: 'content_creation', label: 'Content creation' },
  { value: 'engagement', label: 'Engagement & community' },
  { value: 'ugc', label: 'UGC & testimonials' },
];

export const CAMPAIGN_PLATFORMS: {
  value: CampaignPlatform;
  label: string;
}[] = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'youtube', label: 'YouTube' },
  { value: 'tiktok', label: 'TikTok' },
  { value: 'twitter', label: 'X' },
  { value: 'linkedin', label: 'LinkedIn' },
];

export const CAMPAIGN_STATUSES: {
  value: CampaignStatus;
  label: string;
}[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'completed', label: 'Completed' },
];
