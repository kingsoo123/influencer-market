import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class SubmitDeliverableDto {
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  summary: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  links: string[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
