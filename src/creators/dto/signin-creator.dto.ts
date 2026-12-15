import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

export class SigninCreatorDto {
  @IsEmail()
  email: string;

  @IsString()
  @IsNotEmpty()
  password: string;
}
