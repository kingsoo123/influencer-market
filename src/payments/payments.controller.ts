import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../creators/auth/jwt-auth.guard';
import { CurrentCreator } from '../creators/decorators/current-creator.decorator';
import { Creator } from '../creators/entities/creator.entity';
import { ProvisionVirtualAccountDto } from './dto/provision-virtual-account.dto';
import { FlutterwaveService } from './flutterwave.service';
import { VirtualAccountsService } from './virtual-accounts.service';

@Controller('creators/me/virtual-account')
@UseGuards(JwtAuthGuard)
export class CreatorVirtualAccountsController {
  constructor(
    private readonly virtualAccountsService: VirtualAccountsService,
  ) {}

  @Get()
  getVirtualAccount(@CurrentCreator() creator: Creator) {
    return this.virtualAccountsService.getForCreator(creator);
  }

  @Get('payments')
  listPayments(@CurrentCreator() creator: Creator) {
    return this.virtualAccountsService.listPaymentsForCreator(creator);
  }

  @Post()
  provisionVirtualAccount(
    @CurrentCreator() creator: Creator,
    @Body() dto: ProvisionVirtualAccountDto,
  ) {
    return this.virtualAccountsService.provisionForCreator(creator, dto.bvn);
  }
}

@Controller('webhooks')
export class FlutterwaveWebhookController {
  constructor(
    private readonly flutterwaveService: FlutterwaveService,
    private readonly virtualAccountsService: VirtualAccountsService,
  ) {}

  @Post('flutterwave')
  async handleFlutterwaveWebhook(
    @Headers('verif-hash') verifHash: string | undefined,
    @Body() payload: Record<string, unknown>,
  ) {
    if (!this.flutterwaveService.verifyWebhookHash(verifHash)) {
      return { status: 'ignored', reason: 'invalid hash' };
    }

    const event = payload.event as string | undefined;
    if (event === 'charge.completed') {
      await this.virtualAccountsService.handleChargeCompleted(payload);
    }

    return { status: 'ok' };
  }
}
