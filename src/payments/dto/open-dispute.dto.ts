import { IsIn, IsString, MaxLength } from 'class-validator';
import { DISPUTE_REASONS } from '../types/escrow.types';

export class OpenDisputeDto {
  @IsIn([...DISPUTE_REASONS])
  reason: (typeof DISPUTE_REASONS)[number];

  @IsString()
  @MaxLength(2000)
  description: string;
}
