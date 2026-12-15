import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches } from 'class-validator';

export class ProvisionBusinessVirtualAccountDto {
  @IsOptional()
  @Transform(({ value }) =>
    value === '' || value === null ? undefined : value,
  )
  @IsString()
  @Matches(/^[1-9]\d{10}$/, {
    message: 'BVN must be exactly 11 digits and cannot start with 0',
  })
  bvn?: string;

  @IsOptional()
  @IsString()
  contactId?: string;
}
