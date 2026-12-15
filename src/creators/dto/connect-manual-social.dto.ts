import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

function normalizeXUsername(value: unknown): string {
  if (typeof value !== 'string') {
    return '';
  }

  const trimmed = value.trim();
  const urlMatch = trimmed.match(
    /^(?:https?:\/\/)?(?:www\.)?(?:x\.com|twitter\.com)\/(@?[A-Za-z0-9_]{1,15})\/?$/i,
  );

  if (urlMatch) {
    return urlMatch[1].replace(/^@/, '');
  }

  return trimmed.replace(/^@/, '');
}

export class ConnectManualSocialDto {
  @Transform(({ value }) => normalizeXUsername(value))
  @IsString()
  @MinLength(1)
  @MaxLength(15)
  @Matches(/^[A-Za-z0-9_]+$/, {
    message:
      'Username can only contain letters, numbers, and underscores (max 15 characters).',
  })
  username: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  followersCount?: number;
}
