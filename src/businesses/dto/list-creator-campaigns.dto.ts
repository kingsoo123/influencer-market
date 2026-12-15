import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import type {
  CampaignObjective,
  CampaignPlatform,
} from '../types/campaign.types';
import {
  CAMPAIGN_OBJECTIVES,
  CAMPAIGN_PLATFORMS,
} from '../types/campaign.types';

const PLATFORM_VALUES = CAMPAIGN_PLATFORMS.map((item) => item.value);
const OBJECTIVE_VALUES = CAMPAIGN_OBJECTIVES.map((item) => item.value);

export type CreatorCampaignSort =
  | 'recommended'
  | 'newest'
  | 'budget_high'
  | 'budget_low'
  | 'ending_soon';

export class ListCreatorCampaignsDto {
  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @IsIn(PLATFORM_VALUES)
  platform?: CampaignPlatform;

  @IsOptional()
  @IsIn(OBJECTIVE_VALUES)
  objective?: CampaignObjective;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minBudget?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxBudget?: number;

  @IsOptional()
  @IsIn(['recommended', 'newest', 'budget_high', 'budget_low', 'ending_soon'])
  sort?: CreatorCampaignSort;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  saved?: boolean;
}
