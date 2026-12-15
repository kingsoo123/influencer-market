import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { PayoutBankDto } from '../payments/dto/payout-bank.dto';
import { BusinessJwtAuthGuard } from './auth/business-jwt-auth.guard';
import { BusinessSettingsService } from './business-settings.service';
import { CurrentBusiness } from './decorators/current-business.decorator';
import { UpdateBusinessSettingsDto } from './dto/update-business-settings.dto';
import { Business } from './entities/business.entity';

@Controller('businesses/me')
@UseGuards(BusinessJwtAuthGuard)
export class BusinessSettingsController {
  constructor(
    private readonly businessSettingsService: BusinessSettingsService,
  ) {}

  @Get('settings')
  getSettings(@CurrentBusiness() business: Business) {
    return this.businessSettingsService.getSettings(business);
  }

  @Patch('settings')
  updateSettings(
    @CurrentBusiness() business: Business,
    @Body() dto: UpdateBusinessSettingsDto,
  ) {
    return this.businessSettingsService.updateSettings(business, dto);
  }

  @Get('refund/banks')
  listRefundBanks(@Query('country') country = 'NG') {
    return this.businessSettingsService.listRefundBanks(country);
  }

  @Post('refund/bank/resolve')
  resolveRefundBank(
    @Body() dto: PayoutBankDto,
    @Query('country') country = 'NG',
  ) {
    return this.businessSettingsService.resolveRefundBank(
      dto.bankCode,
      dto.accountNumber,
      country,
    );
  }

  @Put('refund/bank')
  async saveRefundBank(
    @CurrentBusiness() business: Business,
    @Body() dto: PayoutBankDto,
    @Query('country') country = 'NG',
  ) {
    const refundBank = await this.businessSettingsService.saveRefundBank(
      business,
      dto.bankCode,
      dto.accountNumber,
      country,
    );

    return { refundBank };
  }

  @Delete('refund/bank')
  async clearRefundBank(@CurrentBusiness() business: Business) {
    await this.businessSettingsService.clearRefundBank(business);
    return { refundBank: null };
  }
}
