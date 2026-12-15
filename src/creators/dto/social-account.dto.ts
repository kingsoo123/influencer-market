import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class SocialAccountDto {
  @IsString()
  username: string;

  @IsBoolean()
  connected: boolean;

  @IsOptional()
  @IsString()
  connectedAt?: string | null;
}
