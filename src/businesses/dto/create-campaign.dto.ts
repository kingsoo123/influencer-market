import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  CAMPAIGN_OBJECTIVES,
  CAMPAIGN_PLATFORMS,
  CAMPAIGN_STATUSES,
} from '../types/campaign.types';
import type {
  CampaignObjective,
  CampaignPlatform,
  CampaignStatus,
} from '../types/campaign.types';

const OBJECTIVES = CAMPAIGN_OBJECTIVES.map((item) => item.value);
const PLATFORMS = CAMPAIGN_PLATFORMS.map((item) => item.value);
const STATUSES = CAMPAIGN_STATUSES.map((item) => item.value);

export class CreateCampaignDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title: string;

  @IsIn(OBJECTIVES)
  objective: CampaignObjective;

  @IsString()
  @MinLength(20)
  @MaxLength(5000)
  brief: string;

  @IsInt()
  @Min(100)
  budget: number;

  @IsArray()
  @ArrayMinSize(1)
  @IsIn(PLATFORMS, { each: true })
  platforms: CampaignPlatform[];

  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  niches: string[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  deliverables?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsIn(STATUSES)
  status?: CampaignStatus;
}
