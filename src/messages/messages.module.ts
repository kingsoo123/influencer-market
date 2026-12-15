import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CampaignInterest } from '../businesses/entities/campaign-interest.entity';
import { Campaign } from '../businesses/entities/campaign.entity';
import { Business } from '../businesses/entities/business.entity';
import { Creator } from '../creators/entities/creator.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { BusinessMessagesController } from './business-messages.controller';
import { CreatorMessagesController } from './creator-messages.controller';
import { CampaignConversation } from './entities/campaign-conversation.entity';
import { CampaignMessage } from './entities/campaign-message.entity';
import { MessagingService } from './messaging.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      CampaignConversation,
      CampaignMessage,
      Campaign,
      CampaignInterest,
      Creator,
      Business,
    ]),
    NotificationsModule,
  ],
  controllers: [BusinessMessagesController, CreatorMessagesController],
  providers: [MessagingService],
  exports: [MessagingService],
})
export class MessagesModule {}
