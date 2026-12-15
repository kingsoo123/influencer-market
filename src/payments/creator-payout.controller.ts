import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../creators/auth/jwt-auth.guard';
import { CurrentCreator } from '../creators/decorators/current-creator.decorator';
import { Creator } from '../creators/entities/creator.entity';
import { PayoutBankDto } from './dto/payout-bank.dto';
import { PayoutBankService } from './payout-bank.service';

@Controller('creators/me/payout')
@UseGuards(JwtAuthGuard)
export class CreatorPayoutController {
  constructor(private readonly payoutBankService: PayoutBankService) {}

  @Get('banks')
  listBanks(@Query('country') country = 'NG') {
    return this.payoutBankService.listBanks(country);
  }

  @Post('bank/resolve')
  resolvePayoutBank(@Body() dto: PayoutBankDto, @Query('country') country = 'NG') {
    return this.payoutBankService.resolvePayoutBank(
      dto.bankCode,
      dto.accountNumber,
      country,
    );
  }

  @Put('bank')
  async savePayoutBank(
    @CurrentCreator() creator: Creator,
    @Body() dto: PayoutBankDto,
    @Query('country') country = 'NG',
  ) {
    const payoutBank = await this.payoutBankService.savePayoutBank(
      creator,
      dto.bankCode,
      dto.accountNumber,
      country,
    );

    return { payoutBank };
  }

  @Delete('bank')
  async clearPayoutBank(@CurrentCreator() creator: Creator) {
    await this.payoutBankService.clearPayoutBank(creator);
    return { payoutBank: null };
  }
}
