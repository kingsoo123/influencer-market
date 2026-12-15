import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { CreatorPreferencesDto } from './creator-preferences.dto';

export class UpdateCreatorSettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  handle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  bio?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  niches?: string[];

  @IsOptional()
  @ValidateNested()
  @Type(() => CreatorPreferencesDto)
  preferences?: CreatorPreferencesDto;

  @IsOptional()
  @Transform(({ value }) =>
    value === '' || value === null ? undefined : value,
  )
  @IsString()
  @Matches(/^[1-9]\d{10}$/, {
    message: 'BVN must be exactly 11 digits and cannot start with 0',
  })
  bvn?: string;
}
