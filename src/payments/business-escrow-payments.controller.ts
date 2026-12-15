import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { BusinessJwtAuthGuard } from '../businesses/auth/business-jwt-auth.guard';
import { CurrentBusiness } from '../businesses/decorators/current-business.decorator';
import { Business } from '../businesses/entities/business.entity';
import { EscrowPaymentsService } from './escrow-payments.service';
import type { EscrowStatus } from './types/escrow.types';

const ESCROW_STATUS_FILTERS = new Set([
  'all',
  'held',
  'released',
  'disputed',
  'refunded',
]);

@Controller('businesses/me/escrow-payments')
@UseGuards(BusinessJwtAuthGuard)
export class BusinessEscrowPaymentsController {
  constructor(private readonly escrowPaymentsService: EscrowPaymentsService) {}

  @Get()
  list(
    @CurrentBusiness() business: Business,
    @Query('escrowStatus') escrowStatus?: string,
  ) {
    const filter = ESCROW_STATUS_FILTERS.has(escrowStatus ?? '')
      ? (escrowStatus as EscrowStatus | 'all')
      : 'all';

    return this.escrowPaymentsService.listAllForBusiness(business, filter);
  }
}
