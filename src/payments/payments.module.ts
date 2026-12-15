import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Business } from '../businesses/entities/business.entity';
import { CampaignInterest } from '../businesses/entities/campaign-interest.entity';
import { CampaignDeliverableSubmission } from '../businesses/entities/campaign-deliverable-submission.entity';
import { Campaign } from '../businesses/entities/campaign.entity';
import { Creator } from '../creators/entities/creator.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { BusinessRefundTransfer } from './entities/business-refund-transfer.entity';
import { BusinessVirtualAccount } from './entities/business-virtual-account.entity';
import { CampaignPaymentIntent } from './entities/campaign-payment-intent.entity';
import { CreatorVirtualAccount } from './entities/creator-virtual-account.entity';
import { PaymentDispute } from './entities/payment-dispute.entity';
import { VirtualAccountPayment } from './entities/virtual-account-payment.entity';
import { DisputesService } from './disputes.service';
import { EscrowPaymentsService } from './escrow-payments.service';
import { FlutterwaveService } from './flutterwave.service';
import { BusinessVirtualAccountsController } from './business-virtual-accounts.controller';
import { BusinessEscrowPaymentsController } from './business-escrow-payments.controller';
import { CreatorPayoutController } from './creator-payout.controller';
import {
  CreatorVirtualAccountsController,
  FlutterwaveWebhookController,
} from './payments.controller';
import { PayoutBankService } from './payout-bank.service';
import { CampaignPaymentInstructionsService } from './campaign-payment-instructions.service';
import { VirtualAccountsService } from './virtual-accounts.service';

@Module({
  imports: [
    NotificationsModule,
    TypeOrmModule.forFeature([
      Business,
      Creator,
      Campaign,
      CampaignInterest,
      CampaignDeliverableSubmission,
      CreatorVirtualAccount,
      BusinessVirtualAccount,
      BusinessRefundTransfer,
      CampaignPaymentIntent,
      PaymentDispute,
      VirtualAccountPayment,
    ]),
  ],
  controllers: [
    CreatorVirtualAccountsController,
    BusinessVirtualAccountsController,
    BusinessEscrowPaymentsController,
    CreatorPayoutController,
    FlutterwaveWebhookController,
    AdminController,
  ],
  providers: [
    FlutterwaveService,
    VirtualAccountsService,
    PayoutBankService,
    CampaignPaymentInstructionsService,
    EscrowPaymentsService,
    DisputesService,
    AdminService,
  ],
  exports: [
    VirtualAccountsService,
    FlutterwaveService,
    PayoutBankService,
    CampaignPaymentInstructionsService,
    EscrowPaymentsService,
    DisputesService,
  ],
})
export class PaymentsModule {}
