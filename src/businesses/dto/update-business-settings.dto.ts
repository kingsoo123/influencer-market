import { Type } from 'class-transformer';
import {
  IsArray,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { BusinessAdditionalContactDto } from './business-additional-contact.dto';

export class UpdateBusinessSettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  companyName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  contactFirstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  contactLastName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BusinessAdditionalContactDto)
  additionalContacts?: BusinessAdditionalContactDto[];
}
