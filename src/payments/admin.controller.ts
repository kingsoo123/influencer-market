import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ResolveDisputeDto } from './dto/resolve-dispute.dto';
import { AdminService } from './admin.service';
import { DisputesService } from './disputes.service';
import { AdminApiKeyGuard } from './guards/admin-api-key.guard';
import type {
  AdminPaymentsSort,
  AdminPaymentsFilters,
  AdminRefundTransfersFilters,
  AdminRefundTransfersSort,
} from './admin.service';
import type { EscrowStatus } from './types/escrow.types';
import type { BusinessRefundTransferStatus } from './entities/business-refund-transfer.entity';

@Controller('admin')
@UseGuards(AdminApiKeyGuard)
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly disputesService: DisputesService,
  ) {}

  @Get('overview')
  getOverview() {
    return this.adminService.getOverview();
  }

  @Get('disputes')
  listDisputes(@Query('status') status?: string) {
    return this.disputesService.listForAdmin(status);
  }

  @Get('disputes/:id')
  getDispute(@Param('id') id: string) {
    return this.disputesService.getByIdForAdmin(id);
  }

  @Patch('disputes/:id/review')
  markUnderReview(@Param('id') id: string) {
    return this.disputesService.markUnderReview(id);
  }

  @Patch('disputes/:id/resolve')
  resolveDispute(@Param('id') id: string, @Body() dto: ResolveDisputeDto) {
    return this.disputesService.resolveByAdmin(id, dto);
  }

  @Get('payments')
  listPayments(
    @Query('escrowStatus') escrowStatus?: EscrowStatus,
    @Query('search') search?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('minAmount') minAmount?: string,
    @Query('maxAmount') maxAmount?: string,
    @Query('sort') sort?: AdminPaymentsSort,
  ) {
    const filters: AdminPaymentsFilters = {
      escrowStatus,
      search,
      dateFrom,
      dateTo,
      minAmount,
      maxAmount,
      sort: sort ?? 'newest',
    };

    return this.adminService.listPayments(filters);
  }

  @Get('refund-transfers')
  listRefundTransfers(
    @Query('status') status?: BusinessRefundTransferStatus,
    @Query('search') search?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('minAmount') minAmount?: string,
    @Query('maxAmount') maxAmount?: string,
    @Query('sort') sort?: AdminRefundTransfersSort,
  ) {
    const filters: AdminRefundTransfersFilters = {
      status,
      search,
      dateFrom,
      dateTo,
      minAmount,
      maxAmount,
      sort: sort ?? 'newest',
    };

    return this.adminService.listRefundTransfers(filters);
  }

  @Get('creators')
  listCreators() {
    return this.adminService.listCreators();
  }

  @Get('businesses')
  listBusinesses() {
    return this.adminService.listBusinesses();
  }
}
