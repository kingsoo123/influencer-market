import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Creator } from '../entities/creator.entity';
import { ConnectManualSocialDto } from '../dto/connect-manual-social.dto';
import {
  DEFAULT_SOCIAL_ACCOUNT,
  DEFAULT_SOCIAL_ACCOUNTS,
  isManualSocialPlatform,
  OAuthTokenResult,
  SocialAccount,
  SocialAccounts,
  SocialPlatform,
  SocialProfileData,
  SocialToken,
  SocialTokens,
} from '../types/creator-settings.types';
import { InstagramOAuthProvider } from './providers/instagram-oauth.provider';
import { LinkedInOAuthProvider } from './providers/linkedin-oauth.provider';
import { TikTokOAuthProvider } from './providers/tiktok-oauth.provider';
import { TwitterOAuthProvider } from './providers/twitter-oauth.provider';
import { YoutubeOAuthProvider } from './providers/youtube-oauth.provider';
import { SocialOAuthConfigService } from './social-oauth-config.service';
import { VirtualAccountsService } from '../../payments/virtual-accounts.service';

type OAuthStatePayload = {
  creatorId: string;
  platform: SocialPlatform;
  codeVerifier?: string;
};

export type ConnectedSocialAccount = SocialAccount & {
  platform: SocialPlatform;
};

@Injectable()
export class SocialOAuthService {
  constructor(
    @InjectRepository(Creator)
    private readonly creatorsRepository: Repository<Creator>,
    private readonly jwtService: JwtService,
    private readonly config: SocialOAuthConfigService,
    private readonly youtubeProvider: YoutubeOAuthProvider,
    private readonly instagramProvider: InstagramOAuthProvider,
    private readonly tiktokProvider: TikTokOAuthProvider,
    private readonly twitterProvider: TwitterOAuthProvider,
    private readonly linkedinProvider: LinkedInOAuthProvider,
    private readonly virtualAccountsService: VirtualAccountsService,
  ) {}

  getPlatformStatus(platform: SocialPlatform) {
    if (isManualSocialPlatform(platform)) {
      return {
        platform,
        configured: true,
        connectionMode: 'manual' as const,
      };
    }

    return {
      platform,
      configured: this.config.isPlatformConfigured(platform),
      connectionMode: 'oauth' as const,
    };
  }

  getAuthUrl(creator: Creator, platform: SocialPlatform): string {
    if (isManualSocialPlatform(platform)) {
      throw new BadRequestException(
        `${platform} uses manual profile linking. Add your handle in settings instead.`,
      );
    }

    this.ensurePlatformConfigured(platform);

    const state = this.jwtService.sign(
      { creatorId: creator.id, platform },
      { expiresIn: '15m' },
    );
    return this.getProviderAuthUrl(platform, state);
  }

  async connectManual(
    creator: Creator,
    platform: SocialPlatform,
    dto: ConnectManualSocialDto,
  ): Promise<Creator> {
    if (!isManualSocialPlatform(platform)) {
      throw new BadRequestException('This platform uses OAuth connection.');
    }

    const username = dto.username.replace(/^@/, '').trim();
    if (!username) {
      throw new BadRequestException('Username is required.');
    }

    const socialAccounts = this.normalizeSocialAccounts(creator.socialAccounts);
    socialAccounts[platform] = {
      username,
      displayName: username,
      profileUrl: `https://x.com/${username}`,
      avatarUrl: null,
      connected: true,
      connectedAt: new Date().toISOString(),
      followersCount: dto.followersCount ?? null,
      followingCount: null,
      postsCount: null,
      viewsCount: null,
      statsUpdatedAt: null,
      connectionType: 'manual',
    };

    await this.creatorsRepository.update(creator.id, {
      socialAccounts: structuredClone(socialAccounts),
    });

    await this.virtualAccountsService.syncCreatorVerifiedFlag(creator.id);

    return this.creatorsRepository.findOneOrFail({ where: { id: creator.id } });
  }

  async handleCallback(
    platform: SocialPlatform,
    code: string | undefined,
    state: string | undefined,
    error?: string,
  ): Promise<string> {
    const settingsUrl = `${this.config.frontendUrl}/creators/dashboard/settings`;

    if (isManualSocialPlatform(platform)) {
      return `${settingsUrl}?social_error=${encodeURIComponent('X uses manual profile linking.')}`;
    }

    if (error) {
      return `${settingsUrl}?social_error=${encodeURIComponent(error)}`;
    }

    if (!code || !state) {
      return `${settingsUrl}?social_error=${encodeURIComponent('Missing OAuth callback parameters.')}`;
    }

    try {
      const payload = this.verifyState(state);
      if (payload.platform !== platform) {
        throw new BadRequestException('OAuth platform mismatch.');
      }

      const creator = await this.creatorsRepository.findOne({
        where: { id: payload.creatorId },
      });

      if (!creator) {
        throw new NotFoundException('Creator not found.');
      }

      const result = await this.exchangeCode(
        platform,
        code,
        payload.codeVerifier,
      );
      await this.saveConnection(creator, platform, result);
      return `${settingsUrl}?connected=${platform}`;
    } catch (callbackError) {
      const message =
        callbackError instanceof Error
          ? callbackError.message
          : 'Social account connection failed.';
      return `${settingsUrl}?social_error=${encodeURIComponent(message)}`;
    }
  }

  async disconnect(creator: Creator, platform: SocialPlatform) {
    const socialAccounts = this.normalizeSocialAccounts(creator.socialAccounts);
    const socialTokens = this.normalizeSocialTokens(creator.socialTokens);

    socialAccounts[platform] = { ...DEFAULT_SOCIAL_ACCOUNT };
    delete socialTokens[platform];

    creator.socialAccounts = socialAccounts;
    creator.socialTokens = socialTokens;

    await this.creatorsRepository.save(creator);
    await this.virtualAccountsService.syncCreatorVerifiedFlag(creator.id);
    return this.getConnectedAccounts(creator);
  }

  async refreshConnectedAccounts(creator: Creator) {
    const socialTokens = this.normalizeSocialTokens(creator.socialTokens);
    const socialAccounts = this.normalizeSocialAccounts(creator.socialAccounts);

    for (const platform of Object.keys(socialTokens) as SocialPlatform[]) {
      const token = socialTokens[platform];
      if (!token?.accessToken) continue;

      try {
        const profile = await this.refreshProfile(platform, token);
        socialAccounts[platform] = this.buildSocialAccount(profile, token, true);
      } catch {
        // Keep the previous snapshot if a refresh fails.
      }
    }

    creator.socialAccounts = socialAccounts;
    const saved = await this.creatorsRepository.save(creator);
    return this.getConnectedAccounts(saved);
  }

  getConnectedAccounts(creator: Creator): ConnectedSocialAccount[] {
    const accounts = this.normalizeSocialAccounts(creator.socialAccounts);

    return (Object.keys(accounts) as SocialPlatform[])
      .filter((platform) => accounts[platform]?.connected)
      .map((platform) => ({
        platform,
        ...accounts[platform]!,
      }));
  }

  private async saveConnection(
    creator: Creator,
    platform: SocialPlatform,
    result: OAuthTokenResult,
  ) {
    const socialAccounts = this.normalizeSocialAccounts(creator.socialAccounts);
    const socialTokens = this.normalizeSocialTokens(creator.socialTokens);

    socialAccounts[platform] = this.buildSocialAccount(
      result.profile,
      result.tokens,
      true,
    );
    socialTokens[platform] = result.tokens;

    creator.socialAccounts = socialAccounts;
    creator.socialTokens = socialTokens;

    await this.creatorsRepository.save(creator);
    await this.virtualAccountsService.syncCreatorVerifiedFlag(creator.id);
  }

  private buildSocialAccount(
    profile: SocialProfileData,
    _token: SocialToken,
    connected: boolean,
  ): SocialAccount {
    return {
      username: profile.username,
      displayName: profile.displayName ?? profile.username,
      profileUrl: profile.profileUrl ?? null,
      avatarUrl: profile.avatarUrl ?? null,
      connected,
      connectedAt: connected ? new Date().toISOString() : null,
      followersCount: profile.followersCount ?? null,
      followingCount: profile.followingCount ?? null,
      postsCount: profile.postsCount ?? null,
      viewsCount: profile.viewsCount ?? null,
      statsUpdatedAt: new Date().toISOString(),
      connectionType: 'oauth',
    };
  }

  private async exchangeCode(
    platform: SocialPlatform,
    code: string,
    codeVerifier?: string,
  ): Promise<OAuthTokenResult> {
    switch (platform) {
      case 'youtube':
        return this.youtubeProvider.exchangeCode(code);
      case 'instagram':
        return this.instagramProvider.exchangeCode(code);
      case 'tiktok':
        return this.tiktokProvider.exchangeCode(code);
      case 'twitter':
        if (!codeVerifier) {
          throw new BadRequestException('Missing X OAuth verifier.');
        }
        return this.twitterProvider.exchangeCode(code, codeVerifier);
      case 'linkedin':
        return this.linkedinProvider.exchangeCode(code);
      default:
        throw new BadRequestException('Unsupported platform.');
    }
  }

  private async refreshProfile(
    platform: SocialPlatform,
    token: SocialToken,
  ): Promise<SocialProfileData> {
    switch (platform) {
      case 'youtube':
        return this.youtubeProvider.refreshProfile(token);
      case 'instagram':
        return this.instagramProvider.refreshProfile(token);
      case 'tiktok':
        return this.tiktokProvider.refreshProfile(token);
      case 'twitter':
        return this.twitterProvider.refreshProfile(token);
      case 'linkedin':
        return this.linkedinProvider.refreshProfile(token);
      default:
        throw new BadRequestException('Unsupported platform.');
    }
  }

  private getProviderAuthUrl(platform: SocialPlatform, state: string): string {
    switch (platform) {
      case 'youtube':
        return this.youtubeProvider.getAuthUrl(state);
      case 'instagram':
        return this.instagramProvider.getAuthUrl(state);
      case 'tiktok':
        return this.tiktokProvider.getAuthUrl(state);
      case 'linkedin':
        return this.linkedinProvider.getAuthUrl(state);
      default:
        throw new BadRequestException('Unsupported platform.');
    }
  }

  private verifyState(state: string): OAuthStatePayload {
    return this.jwtService.verify<OAuthStatePayload>(state);
  }

  private ensurePlatformConfigured(platform: SocialPlatform) {
    if (!this.config.isPlatformConfigured(platform)) {
      throw new BadRequestException(
        `${platform} OAuth is not configured on the server. Add the platform API credentials to the backend environment.`,
      );
    }
  }

  normalizeSocialAccounts(accounts?: SocialAccounts | null): SocialAccounts {
    const normalized: SocialAccounts = {
      instagram: { ...DEFAULT_SOCIAL_ACCOUNT },
      youtube: { ...DEFAULT_SOCIAL_ACCOUNT },
      tiktok: { ...DEFAULT_SOCIAL_ACCOUNT },
      twitter: { ...DEFAULT_SOCIAL_ACCOUNT },
      linkedin: { ...DEFAULT_SOCIAL_ACCOUNT },
    };

    if (!accounts) return normalized;

    for (const platform of Object.keys(normalized) as SocialPlatform[]) {
      const account = accounts[platform];
      if (!account) continue;
      normalized[platform] = {
        ...DEFAULT_SOCIAL_ACCOUNT,
        ...account,
      };
    }

    return normalized;
  }

  private normalizeSocialTokens(tokens?: SocialTokens | null): SocialTokens {
    return { ...(tokens ?? {}) };
  }
}
