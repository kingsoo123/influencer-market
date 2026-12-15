import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { BusinessJwtAuthGuard } from '../businesses/auth/business-jwt-auth.guard';
import { CurrentBusiness } from '../businesses/decorators/current-business.decorator';
import { Business } from '../businesses/entities/business.entity';
import { SendMessageDto } from './dto/send-message.dto';
import { StartConversationDto } from './dto/start-conversation.dto';
import { MessagingService } from './messaging.service';

@Controller('businesses/me/conversations')
@UseGuards(BusinessJwtAuthGuard)
export class BusinessMessagesController {
  constructor(private readonly messagingService: MessagingService) {}

  @Get()
  list(@CurrentBusiness() business: Business) {
    return this.messagingService.listForBusiness(business.id);
  }

  @Post()
  start(
    @CurrentBusiness() business: Business,
    @Body() dto: StartConversationDto,
  ) {
    return this.messagingService.startForBusiness(business, dto);
  }

  @Get(':id')
  getOne(
    @CurrentBusiness() business: Business,
    @Param('id') id: string,
  ) {
    return this.messagingService.getForBusiness(business.id, id);
  }

  @Post(':id/messages')
  sendMessage(
    @CurrentBusiness() business: Business,
    @Param('id') id: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.messagingService.sendFromBusiness(business, id, dto);
  }
}
