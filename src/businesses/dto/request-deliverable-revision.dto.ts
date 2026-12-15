import { IsString, MaxLength, MinLength } from 'class-validator';

export class RequestDeliverableRevisionDto {
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  feedback: string;
}
