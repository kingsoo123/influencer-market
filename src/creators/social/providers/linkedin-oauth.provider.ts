import { Injectable } from '@nestjs/common';
import {
  OAuthTokenResult,
  SocialProfileData,
  SocialToken,
} from '../../types/creator-settings.types';
import { SocialOAuthConfigService } from '../social-oauth-config.service';
import { exchangeJson } from '../social-oauth.utils';

type LinkedInTokenResponse = {
  access_token: string;
  expires_in?: number;
  refresh_token?: string;
};

type LinkedInProfileResponse = {
  sub: string;
  name?: string;
  given_name?: string;
  family_name?: string;
  picture?: string;
  vanityName?: string;
};

@Injectable()
export class LinkedInOAuthProvider {
  constructor(private readonly config: SocialOAuthConfigService) {}

  isConfigured(): boolean {
    return this.config.isPlatformConfigured('linkedin');
  }

  getAuthUrl(state: string): string {
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: this.config.getLinkedInClientId()!,
      redirect_uri: this.config.getRedirectUri('linkedin'),
      scope: 'openid profile email',
      state,
    });

    return `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;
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
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.config.getRedirectUri('linkedin'),
      client_id: this.config.getLinkedInClientId()!,
      client_secret: this.config.getLinkedInClientSecret()!,
    });

    const data = await exchangeJson<LinkedInTokenResponse>(
      'https://www.linkedin.com/oauth/v2/accessToken',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      },
    );

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? null,
      expiresAt: data.expires_in
        ? new Date(Date.now() + data.expires_in * 1000).toISOString()
        : null,
    };
  }

  private async fetchProfile(accessToken: string): Promise<SocialProfileData> {
    const profile = await exchangeJson<LinkedInProfileResponse>(
      'https://api.linkedin.com/v2/userinfo',
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );

    const username = profile.vanityName ?? profile.sub;

    return {
      platformUserId: profile.sub,
      username,
      displayName:
        profile.name ??
        [profile.given_name, profile.family_name].filter(Boolean).join(' ') ??
        'LinkedIn creator',
      profileUrl: profile.vanityName
        ? `https://www.linkedin.com/in/${profile.vanityName}`
        : null,
      avatarUrl: profile.picture ?? null,
      followersCount: null,
      followingCount: null,
      postsCount: null,
    };
  }
}
