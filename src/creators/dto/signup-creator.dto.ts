import {
  IsEmail,
  IsNotEmpty,
  IsString,
  Length,
  Matches,
  MinLength,
} from 'class-validator';

export class SignupCreatorDto {
  @IsString()
  @IsNotEmpty()
  firstName: string;

  @IsString()
  @IsNotEmpty()
  lastName: string;

  @IsEmail()
  email: string;

  @IsString()
  @Length(2, 2)
  countryCode: string;

  @IsString()
  @Matches(/^\d{6,15}$/)
  phone: string;

  @IsString()
  @Matches(/^[1-9]\d{10}$/, {
    message: 'BVN must be exactly 11 digits and cannot start with 0',
  })
  bvn: string;

  @IsString()
  @MinLength(8)
  password: string;
}
