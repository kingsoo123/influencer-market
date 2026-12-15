import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { BusinessJwtAuthGuard } from './auth/business-jwt-auth.guard';
import { CampaignInterestsService } from './campaign-interests.service';
import { CampaignsService } from './campaigns.service';
import { CurrentBusiness } from './decorators/current-business.decorator';
import { CreateCampaignDto } from './dto/create-campaign.dto';
import { Business } from './entities/business.entity';
import { EscrowPaymentsService } from '../payments/escrow-payments.service';
import { CampaignPaymentInstructionsService } from '../payments/campaign-payment-instructions.service';
import { DisputesService } from '../payments/disputes.service';
import { OpenDisputeDto } from '../payments/dto/open-dispute.dto';
import { RequestDeliverableRevisionDto } from './dto/request-deliverable-revision.dto';
import { CampaignDeliverablesService } from './campaign-deliverables.service';

@Controller('businesses/me/campaigns')
@UseGuards(BusinessJwtAuthGuard)
export class BusinessCampaignsController {
  constructor(
    private readonly campaignsService: CampaignsService,
    private readonly campaignInterestsService: CampaignInterestsService,
    private readonly campaignDeliverablesService: CampaignDeliverablesService,
    private readonly escrowPaymentsService: EscrowPaymentsService,
    private readonly campaignPaymentInstructionsService: CampaignPaymentInstructionsService,
    private readonly disputesService: DisputesService,
  ) {}

  @Post()
  create(
    @CurrentBusiness() business: Business,
    @Body() dto: CreateCampaignDto,
  ) {
    return this.campaignsService.create(business, dto);
  }

  @Get()
  list(@CurrentBusiness() business: Business) {
    return this.campaignsService.listForBusiness(business.id);
  }

  @Get(':id/interests')
  listInterests(
    @CurrentBusiness() business: Business,
    @Param('id') id: string,
  ) {
    return this.campaignInterestsService.listForBusiness(business, id);
  }

  @Patch(':id/interests/:interestId/accept')
  acceptInterest(
    @CurrentBusiness() business: Business,
    @Param('id') id: string,
    @Param('interestId') interestId: string,
  ) {
    return this.campaignInterestsService.acceptForBusiness(
      business,
      id,
      interestId,
    );
  }

  @Patch(':id/interests/:interestId/unaccept')
  unacceptInterest(
    @CurrentBusiness() business: Business,
    @Param('id') id: string,
    @Param('interestId') interestId: string,
  ) {
    return this.campaignInterestsService.unacceptForBusiness(
      business,
      id,
      interestId,
    );
  }

  @Get(':id/payment-instructions')
  listPaymentInstructions(
    @CurrentBusiness() business: Business,
    @Param('id') id: string,
  ) {
    return this.campaignPaymentInstructionsService.listForCampaign(
      business,
      id,
    );
  }

  @Get(':id/deliverables')
  listDeliverables(
    @CurrentBusiness() business: Business,
    @Param('id') id: string,
  ) {
    return this.campaignDeliverablesService.listForBusiness(business, id);
  }

  @Patch(':id/deliverables/:interestId/approve')
  approveDeliverables(
    @CurrentBusiness() business: Business,
    @Param('id') id: string,
    @Param('interestId') interestId: string,
  ) {
    return this.campaignDeliverablesService.approveForBusiness(
      business,
      id,
      interestId,
    );
  }

  @Patch(':id/deliverables/:interestId/revision')
  requestDeliverableRevision(
    @CurrentBusiness() business: Business,
    @Param('id') id: string,
    @Param('interestId') interestId: string,
    @Body() dto: RequestDeliverableRevisionDto,
  ) {
    return this.campaignDeliverablesService.requestRevisionForBusiness(
      business,
      id,
      interestId,
      dto,
    );
  }

  @Get(':id/escrow-payments')
  listEscrowPayments(
    @CurrentBusiness() business: Business,
    @Param('id') id: string,
  ) {
    return this.escrowPaymentsService.listHeldForCampaign(business, id);
  }

  @Patch(':id/escrow-payments/:paymentId/approve')
  approveEscrowPayment(
    @CurrentBusiness() business: Business,
    @Param('id') id: string,
    @Param('paymentId') paymentId: string,
  ) {
    return this.escrowPaymentsService.approveForCampaign(
      business,
      id,
      paymentId,
    );
  }

  @Post(':id/escrow-payments/:paymentId/dispute')
  openEscrowDispute(
    @CurrentBusiness() business: Business,
    @Param('id') id: string,
    @Param('paymentId') paymentId: string,
    @Body() dto: OpenDisputeDto,
  ) {
    return this.disputesService.openByBusiness(business, id, paymentId, dto);
  }

  @Get(':id')
  getOne(
    @CurrentBusiness() business: Business,
    @Param('id') id: string,
  ) {
    return this.campaignsService.getForBusiness(business.id, id);
  }
}
