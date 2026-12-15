import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Creator } from '../creators/entities/creator.entity';
import { BusinessNotificationsController } from './business-notifications.controller';
import { CampaignNotificationsService } from './campaign-notifications.service';
import { CreatorNotificationsController } from './creator-notifications.controller';
import { EmailService } from './email.service';
import { BusinessNotification } from './entities/business-notification.entity';
import { CreatorNotification } from './entities/creator-notification.entity';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([
      CreatorNotification,
      BusinessNotification,
      Creator,
    ]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
      }),
    }),
  ],
  controllers: [CreatorNotificationsController, BusinessNotificationsController],
  providers: [
    EmailService,
    NotificationsService,
    NotificationsGateway,
    CampaignNotificationsService,
  ],
  exports: [EmailService, NotificationsService, CampaignNotificationsService, NotificationsGateway],
})
export class NotificationsModule {}
