import {
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../creators/auth/jwt-auth.guard';
import { CurrentCreator } from '../creators/decorators/current-creator.decorator';
import { Creator } from '../creators/entities/creator.entity';
import { NotificationsService } from './notifications.service';

@Controller('creators/me/notifications')
@UseGuards(JwtAuthGuard)
export class CreatorNotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  list(@CurrentCreator() creator: Creator) {
    return this.notificationsService.listForCreator(creator.id);
  }

  @Get('unread-count')
  unreadCount(@CurrentCreator() creator: Creator) {
    return this.notificationsService.countUnread(creator.id);
  }

  @Patch(':id/read')
  markRead(
    @CurrentCreator() creator: Creator,
    @Param('id') id: string,
  ) {
    return this.notificationsService.markRead(creator.id, id);
  }

  @Post('read-all')
  markAllRead(@CurrentCreator() creator: Creator) {
    return this.notificationsService.markAllRead(creator.id);
  }
}
