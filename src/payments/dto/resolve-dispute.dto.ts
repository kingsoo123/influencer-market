import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import type { DisputeResolution } from '../types/escrow.types';

const RESOLUTIONS = [
  'release_creator',
  'refund_brand',
  'no_action',
] as const satisfies DisputeResolution[];

export class ResolveDisputeDto {
  @IsIn([...RESOLUTIONS])
  resolution: DisputeResolution;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  adminNotes?: string;
}
