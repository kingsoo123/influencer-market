import { IsString, Matches } from 'class-validator';

export class PayoutBankDto {
  @IsString()
  @Matches(/^\d{3,6}$/, { message: 'bankCode must be a valid bank code' })
  bankCode: string;

  @IsString()
  @Matches(/^\d{10}$/, { message: 'accountNumber must be exactly 10 digits' })
  accountNumber: string;
}
