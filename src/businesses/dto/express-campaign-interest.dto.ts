import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class ExpressCampaignInterestDto {
  @IsString()
  @MinLength(20)
  @MaxLength(5000)
  proposal: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  message?: string;
}
