import {
  IsEmail,
  IsNotEmpty,
  IsString,
  Length,
  Matches,
  MinLength,
} from 'class-validator';

export class SignupBusinessDto {
  @IsString()
  @IsNotEmpty()
  companyName: string;

  @IsString()
  @IsNotEmpty()
  contactFirstName: string;

  @IsString()
  @IsNotEmpty()
  contactLastName: string;

  @IsEmail()
  email: string;

  @IsString()
  @Length(2, 2)
  countryCode: string;

  @IsString()
  @Matches(/^\d{6,15}$/)
  phone: string;

  @IsString()
  @MinLength(8)
  password: string;
}
