import { IsBoolean } from 'class-validator';

export class CreatorPreferencesDto {
  @IsBoolean()
  emailNotifications: boolean;

  @IsBoolean()
  campaignAlerts: boolean;

  @IsBoolean()
  messageAlerts: boolean;

  @IsBoolean()
  profilePublic: boolean;

  @IsBoolean()
  showEarnings: boolean;
}
