import { IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class StartConversationDto {
  @IsUUID()
  campaignId: string;

  @IsUUID()
  creatorId: string;

  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  message: string;
}
