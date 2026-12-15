import { Injectable } from '@nestjs/common';
import {
  OAuthTokenResult,
  SocialProfileData,
  SocialToken,
} from '../../types/creator-settings.types';
import { SocialOAuthConfigService } from '../social-oauth-config.service';
import { exchangeJson } from '../social-oauth.utils';

type TikTokTokenResponse = {
  data?: {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    open_id?: string;
  };
};

type TikTokUserResponse = {
  data?: {
    user?: {
      open_id?: string;
      union_id?: string;
      avatar_url?: string;
      display_name?: string;
      username?: string;
      follower_count?: number;
      following_count?: number;
      likes_count?: number;
      video_count?: number;
      profile_deep_link?: string;
    };
  };
};

@Injectable()
export class TikTokOAuthProvider {
  constructor(private readonly config: SocialOAuthConfigService) {}

  isConfigured(): boolean {
    return this.config.isPlatformConfigured('tiktok');
  }

  getAuthUrl(state: string): string {
    const params = new URLSearchParams({
      client_key: this.config.getTikTokClientKey()!,
      response_type: 'code',
      scope: 'user.info.basic,user.info.stats',
      redirect_uri: this.config.getRedirectUri('tiktok'),
      state,
    });

    return `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`;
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
    const body = new URLSearchParams({
      client_key: this.config.getTikTokClientKey()!,
      client_secret: this.config.getTikTokClientSecret()!,
      code,
      grant_type: 'authorization_code',
      redirect_uri: this.config.getRedirectUri('tiktok'),
    });

    const data = await exchangeJson<TikTokTokenResponse>(
      'https://open.tiktokapis.com/v2/oauth/token/',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      },
    );

    const tokenData = data.data;
    if (!tokenData?.access_token) {
      throw new Error('TikTok did not return an access token.');
    }

    return {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token ?? null,
      expiresAt: tokenData.expires_in
        ? new Date(Date.now() + tokenData.expires_in * 1000).toISOString()
        : null,
    };
  }

  private async fetchProfile(accessToken: string): Promise<SocialProfileData> {
    const data = await exchangeJson<TikTokUserResponse>(
      'https://open.tiktokapis.com/v2/user/info/?fields=open_id,union_id,avatar_url,display_name,username,follower_count,following_count,likes_count,video_count,profile_deep_link',
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );

    const user = data.data?.user;
    if (!user) {
      throw new Error('TikTok user profile could not be loaded.');
    }

    return {
      platformUserId: user.open_id ?? user.union_id ?? user.username ?? 'tiktok',
      username: user.username ?? user.display_name ?? 'tiktok-user',
      displayName: user.display_name ?? user.username ?? 'TikTok creator',
      profileUrl: user.profile_deep_link ?? null,
      avatarUrl: user.avatar_url ?? null,
      followersCount: user.follower_count ?? null,
      followingCount: user.following_count ?? null,
      postsCount: user.video_count ?? null,
      viewsCount: user.likes_count ?? null,
    };
  }
}
