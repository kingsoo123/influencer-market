import {
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { BusinessJwtAuthGuard } from '../businesses/auth/business-jwt-auth.guard';
import { CurrentBusiness } from '../businesses/decorators/current-business.decorator';
import { Business } from '../businesses/entities/business.entity';
import { NotificationsService } from './notifications.service';

@Controller('businesses/me/notifications')
@UseGuards(BusinessJwtAuthGuard)
export class BusinessNotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  list(@CurrentBusiness() business: Business) {
    return this.notificationsService.listForBusiness(business.id);
  }

  @Get('unread-count')
  unreadCount(@CurrentBusiness() business: Business) {
    return this.notificationsService.countUnreadForBusiness(business.id);
  }

  @Patch(':id/read')
  markRead(
    @CurrentBusiness() business: Business,
    @Param('id') id: string,
  ) {
    return this.notificationsService.markReadForBusiness(business.id, id);
  }

  @Post('read-all')
  markAllRead(@CurrentBusiness() business: Business) {
    return this.notificationsService.markAllReadForBusiness(business.id);
  }
}
