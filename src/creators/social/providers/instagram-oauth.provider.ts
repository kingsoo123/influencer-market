import { Injectable } from '@nestjs/common';
import {
  OAuthTokenResult,
  SocialProfileData,
  SocialToken,
} from '../../types/creator-settings.types';
import { SocialOAuthConfigService } from '../social-oauth-config.service';
import { exchangeJson } from '../social-oauth.utils';

type MetaTokenResponse = {
  access_token: string;
  token_type?: string;
  expires_in?: number;
};

type MetaPagesResponse = {
  data?: Array<{
    id: string;
    name?: string;
    instagram_business_account?: { id: string };
  }>;
};

type InstagramProfileResponse = {
  id: string;
  username?: string;
  name?: string;
  profile_picture_url?: string;
  followers_count?: number;
  follows_count?: number;
  media_count?: number;
};

@Injectable()
export class InstagramOAuthProvider {
  constructor(private readonly config: SocialOAuthConfigService) {}

  isConfigured(): boolean {
    return this.config.isPlatformConfigured('instagram');
  }

  getAuthUrl(state: string): string {
    const params = new URLSearchParams({
      client_id: this.config.getMetaAppId()!,
      redirect_uri: this.config.getRedirectUri('instagram'),
      response_type: 'code',
      scope: [
        'instagram_basic',
        'instagram_manage_insights',
        'pages_show_list',
        'pages_read_engagement',
      ].join(','),
      state,
    });

    return `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`;
  }

  async exchangeCode(code: string): Promise<OAuthTokenResult> {
    const token = await this.fetchToken(code);
    const profile = await this.fetchProfile(token.accessToken);
    return { tokens: token, profile };
  }

  async refreshProfile(token: SocialToken): Promise<SocialProfileData> {
    return this.fetchProfile(token.accessToken);
  }

  private async fetchToken(code: string): Promise<SocialToken> {
    const params = new URLSearchParams({
      client_id: this.config.getMetaAppId()!,
      client_secret: this.config.getMetaAppSecret()!,
      redirect_uri: this.config.getRedirectUri('instagram'),
      code,
    });

    const data = await exchangeJson<MetaTokenResponse>(
      `https://graph.facebook.com/v21.0/oauth/access_token?${params.toString()}`,
    );

    return {
      accessToken: data.access_token,
      refreshToken: null,
      expiresAt: data.expires_in
        ? new Date(Date.now() + data.expires_in * 1000).toISOString()
        : null,
    };
  }

  private async fetchProfile(accessToken: string): Promise<SocialProfileData> {
    const pages = await exchangeJson<MetaPagesResponse>(
      'https://graph.facebook.com/v21.0/me/accounts?fields=id,name,instagram_business_account&access_token=' +
        encodeURIComponent(accessToken),
    );

    const pageWithInstagram = pages.data?.find(
      (page) => page.instagram_business_account?.id,
    );

    const instagramAccountId =
      pageWithInstagram?.instagram_business_account?.id;

    if (!instagramAccountId) {
      throw new Error(
        'No Instagram Business account found. Link Instagram to a Facebook Page first.',
      );
    }

    const profile = await exchangeJson<InstagramProfileResponse>(
      `https://graph.facebook.com/v21.0/${instagramAccountId}?fields=id,username,name,profile_picture_url,followers_count,follows_count,media_count&access_token=${encodeURIComponent(accessToken)}`,
    );

    return {
      platformUserId: profile.id,
      username: profile.username ?? profile.id,
      displayName: profile.name ?? profile.username ?? 'Instagram creator',
      profileUrl: profile.username
        ? `https://www.instagram.com/${profile.username}`
        : null,
      avatarUrl: profile.profile_picture_url ?? null,
      followersCount: profile.followers_count ?? null,
      followingCount: profile.follows_count ?? null,
      postsCount: profile.media_count ?? null,
    };
  }
}
