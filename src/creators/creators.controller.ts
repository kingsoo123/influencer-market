import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { CampaignInterestsService } from '../businesses/campaign-interests.service';
import { CampaignSavesService } from '../businesses/campaign-saves.service';
import { CampaignsService } from '../businesses/campaigns.service';
import { ExpressCampaignInterestDto } from '../businesses/dto/express-campaign-interest.dto';
import { ListCreatorCampaignsDto } from '../businesses/dto/list-creator-campaigns.dto';
import { SubmitDeliverableDto } from '../businesses/dto/submit-deliverable.dto';
import { CampaignDeliverablesService } from '../businesses/campaign-deliverables.service';
import { CreatorsService } from './creators.service';
import { CurrentCreator } from './decorators/current-creator.decorator';
import { SigninCreatorDto } from './dto/signin-creator.dto';
import { SignupCreatorDto } from './dto/signup-creator.dto';
import { ConnectManualSocialDto } from './dto/connect-manual-social.dto';
import { UpdateCreatorSettingsDto } from './dto/update-creator-settings.dto';
import { Creator } from './entities/creator.entity';
import { SocialOAuthService } from './social/social-oauth.service';
import type { SocialPlatform } from './types/creator-settings.types';

@Controller('creators')
export class CreatorsController {
  constructor(
    private readonly creatorsService: CreatorsService,
    private readonly socialOAuthService: SocialOAuthService,
    private readonly campaignsService: CampaignsService,
    private readonly campaignInterestsService: CampaignInterestsService,
    private readonly campaignSavesService: CampaignSavesService,
    private readonly campaignDeliverablesService: CampaignDeliverablesService,
  ) {}

  @Post('signup')
  signup(@Body() dto: SignupCreatorDto) {
    return this.creatorsService.signup(dto);
  }

  @Post('signin')
  signin(@Body() dto: SigninCreatorDto) {
    return this.creatorsService.signin(dto);
  }

  @Post('signout')
  signout() {
    return this.creatorsService.signout();
  }

  @Get('discover')
  discoverCreators() {
    return this.creatorsService.discoverCreators();
  }

  @Get('discover/:id')
  discoverCreator(@Param('id') id: string) {
    return this.creatorsService.discoverCreator(id);
  }

  @Get('me/settings')
  @UseGuards(JwtAuthGuard)
  getSettings(@CurrentCreator() creator: Creator) {
    return this.creatorsService.getSettings(creator);
  }

  @Get('me/campaigns')
  @UseGuards(JwtAuthGuard)
  listCampaigns(
    @CurrentCreator() creator: Creator,
    @Query() query: ListCreatorCampaignsDto,
  ) {
    return this.campaignsService.listForCreator(creator, query);
  }

  @Get('me/campaigns/:id')
  @UseGuards(JwtAuthGuard)
  async getCampaign(
    @CurrentCreator() creator: Creator,
    @Param('id') id: string,
  ) {
    const campaign = await this.campaignsService.getForCreator(creator, id);
    const [interest, saved] = await Promise.all([
      this.campaignInterestsService.getForCreator(creator, id),
      this.campaignSavesService.isSaved(creator.id, id),
    ]);

    return { ...campaign, interest, saved };
  }

  @Post('me/campaigns/:id/save')
  @UseGuards(JwtAuthGuard)
  saveCampaign(
    @CurrentCreator() creator: Creator,
    @Param('id') id: string,
  ) {
    return this.campaignSavesService.save(creator, id);
  }

  @Delete('me/campaigns/:id/save')
  @UseGuards(JwtAuthGuard)
  unsaveCampaign(
    @CurrentCreator() creator: Creator,
    @Param('id') id: string,
  ) {
    return this.campaignSavesService.unsave(creator, id);
  }

  @Post('me/campaigns/:id/interest')
  @UseGuards(JwtAuthGuard)
  expressCampaignInterest(
    @CurrentCreator() creator: Creator,
    @Param('id') id: string,
    @Body() dto: ExpressCampaignInterestDto,
  ) {
    return this.campaignInterestsService.express(creator, id, dto);
  }

  @Delete('me/campaigns/:id/interest')
  @UseGuards(JwtAuthGuard)
  withdrawCampaignInterest(
    @CurrentCreator() creator: Creator,
    @Param('id') id: string,
  ) {
    return this.campaignInterestsService.withdraw(creator, id);
  }

  @Get('me/campaigns/:id/deliverables')
  @UseGuards(JwtAuthGuard)
  getCampaignDeliverables(
    @CurrentCreator() creator: Creator,
    @Param('id') id: string,
  ) {
    return this.campaignDeliverablesService.getForCreator(creator, id);
  }

  @Post('me/campaigns/:id/deliverables')
  @UseGuards(JwtAuthGuard)
  submitCampaignDeliverables(
    @CurrentCreator() creator: Creator,
    @Param('id') id: string,
    @Body() dto: SubmitDeliverableDto,
  ) {
    return this.campaignDeliverablesService.submitForCreator(creator, id, dto);
  }

  @Patch('me/settings')
  @UseGuards(JwtAuthGuard)
  updateSettings(
    @CurrentCreator() creator: Creator,
    @Body() dto: UpdateCreatorSettingsDto,
  ) {
    return this.creatorsService.updateSettings(creator, dto);
  }

  @Post('me/profile-image')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('image', {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  uploadProfileImage(
    @CurrentCreator() creator: Creator,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.creatorsService.updateProfileImage(creator, file);
  }

  @Get('me/social/platforms')
  @UseGuards(JwtAuthGuard)
  getSocialPlatforms() {
    const platforms: SocialPlatform[] = [
      'instagram',
      'youtube',
      'tiktok',
      'twitter',
      'linkedin',
    ];

    return platforms.map((platform) =>
      this.socialOAuthService.getPlatformStatus(platform),
    );
  }

  @Get('me/social/connected')
  @UseGuards(JwtAuthGuard)
  getConnectedSocialAccounts(@CurrentCreator() creator: Creator) {
    return this.socialOAuthService.getConnectedAccounts(creator);
  }

  @Post('me/social/:platform/manual')
  @UseGuards(JwtAuthGuard)
  async connectManualSocialAccount(
    @CurrentCreator() creator: Creator,
    @Param('platform') platform: string,
    @Body() dto: ConnectManualSocialDto,
  ) {
    const updated = await this.socialOAuthService.connectManual(
      creator,
      platform as SocialPlatform,
      dto,
    );

    return this.creatorsService.getSettings(updated);
  }

  @Get('me/social/:platform/auth-url')
  @UseGuards(JwtAuthGuard)
  getSocialAuthUrl(
    @CurrentCreator() creator: Creator,
    @Param('platform') platform: string,
  ) {
    const socialPlatform = platform as SocialPlatform;

    return {
      platform: socialPlatform,
      url: this.socialOAuthService.getAuthUrl(creator, socialPlatform),
    };
  }

  @Post('me/social/refresh')
  @UseGuards(JwtAuthGuard)
  refreshConnectedSocialAccounts(@CurrentCreator() creator: Creator) {
    return this.socialOAuthService.refreshConnectedAccounts(creator);
  }

  @Delete('me/social/:platform')
  @UseGuards(JwtAuthGuard)
  disconnectSocialAccount(
    @CurrentCreator() creator: Creator,
    @Param('platform') platform: string,
  ) {
    return this.socialOAuthService.disconnect(
      creator,
      platform as SocialPlatform,
    );
  }

  @Get('social/:platform/callback')
  async socialOAuthCallback(
    @Param('platform') platform: string,
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Res() res: Response,
  ) {
    const redirectUrl = await this.socialOAuthService.handleCallback(
      platform as SocialPlatform,
      code,
      state,
      error,
    );
    return res.redirect(redirectUrl);
  }
}
