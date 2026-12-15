import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Creator } from '../creators/entities/creator.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { PaymentsModule } from '../payments/payments.module';
import { BusinessJwtStrategy } from './auth/business-jwt.strategy';
import { BusinessCampaignsController } from './business-campaigns.controller';
import { BusinessSettingsController } from './business-settings.controller';
import { BusinessSettingsService } from './business-settings.service';
import { BusinessesController } from './businesses.controller';
import { BusinessesService } from './businesses.service';
import { CampaignInterestsService } from './campaign-interests.service';
import { CampaignsService } from './campaigns.service';
import { Business } from './entities/business.entity';
import { CampaignDeliverableSubmission } from './entities/campaign-deliverable-submission.entity';
import { CampaignInterest } from './entities/campaign-interest.entity';
import { CampaignSave } from './entities/campaign-save.entity';
import { Campaign } from './entities/campaign.entity';
import { CampaignDeliverablesService } from './campaign-deliverables.service';
import { CampaignSavesService } from './campaign-saves.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Business,
      Campaign,
      CampaignInterest,
      CampaignSave,
      CampaignDeliverableSubmission,
      Creator,
    ]),
    NotificationsModule,
    PaymentsModule,
    PassportModule.register({ defaultStrategy: 'jwt-business' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: config.get<string>('JWT_EXPIRES_IN', '7d') as `${number}d`,
        },
      }),
    }),
  ],
  controllers: [
    BusinessesController,
    BusinessCampaignsController,
    BusinessSettingsController,
  ],
  providers: [
    BusinessesService,
    BusinessSettingsService,
    CampaignsService,
    CampaignInterestsService,
    CampaignSavesService,
    CampaignDeliverablesService,
    BusinessJwtStrategy,
  ],
  exports: [
    CampaignsService,
    CampaignInterestsService,
    CampaignSavesService,
    CampaignDeliverablesService,
  ],
})
export class BusinessesModule {}
