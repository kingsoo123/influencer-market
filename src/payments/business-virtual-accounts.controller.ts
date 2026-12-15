import {
  Body,
  Controller,
  Get,
  Post,
  UseGuards,
} from '@nestjs/common';
import { BusinessJwtAuthGuard } from '../businesses/auth/business-jwt-auth.guard';
import { CurrentBusiness } from '../businesses/decorators/current-business.decorator';
import { Business } from '../businesses/entities/business.entity';
import { ProvisionBusinessVirtualAccountDto } from './dto/provision-business-virtual-account.dto';
import { VirtualAccountsService } from './virtual-accounts.service';

@Controller('businesses/me/virtual-account')
@UseGuards(BusinessJwtAuthGuard)
export class BusinessVirtualAccountsController {
  constructor(
    private readonly virtualAccountsService: VirtualAccountsService,
  ) {}

  @Get()
  getVirtualAccount(@CurrentBusiness() business: Business) {
    return this.virtualAccountsService.getForBusiness(business);
  }

  @Get('refunds')
  listRefundTransfers(@CurrentBusiness() business: Business) {
    return this.virtualAccountsService.listRefundTransfersForBusiness(
      business.id,
    );
  }

  @Post()
  provisionVirtualAccount(
    @CurrentBusiness() business: Business,
    @Body() dto: ProvisionBusinessVirtualAccountDto,
  ) {
    return this.virtualAccountsService.provisionForBusiness(
      business,
      dto.bvn,
      dto.contactId ?? 'primary',
    );
  }
}
