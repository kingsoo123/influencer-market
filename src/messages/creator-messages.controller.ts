import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../creators/auth/jwt-auth.guard';
import { CurrentCreator } from '../creators/decorators/current-creator.decorator';
import { Creator } from '../creators/entities/creator.entity';
import { SendMessageDto } from './dto/send-message.dto';
import { MessagingService } from './messaging.service';

@Controller('creators/me/conversations')
@UseGuards(JwtAuthGuard)
export class CreatorMessagesController {
  constructor(private readonly messagingService: MessagingService) {}

  @Get()
  list(@CurrentCreator() creator: Creator) {
    return this.messagingService.listForCreator(creator.id);
  }

  @Get(':id')
  getOne(@CurrentCreator() creator: Creator, @Param('id') id: string) {
    return this.messagingService.getForCreator(creator.id, id);
  }

  @Post(':id/messages')
  sendMessage(
    @CurrentCreator() creator: Creator,
    @Param('id') id: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.messagingService.sendFromCreator(creator, id, dto);
  }
}
