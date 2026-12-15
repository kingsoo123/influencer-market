import { Injectable } from '@nestjs/common';
import {
  OAuthTokenResult,
  SocialProfileData,
  SocialToken,
} from '../../types/creator-settings.types';
import { SocialOAuthConfigService } from '../social-oauth-config.service';
import {
  exchangeJson,
  generateCodeChallenge,
  generateCodeVerifier,
} from '../social-oauth.utils';

type TwitterTokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
};

type TwitterUserResponse = {
  data?: {
    id: string;
    name?: string;
    username?: string;
    profile_image_url?: string;
    public_metrics?: {
      followers_count?: number;
      following_count?: number;
      tweet_count?: number;
    };
  };
};

@Injectable()
export class TwitterOAuthProvider {
  constructor(private readonly config: SocialOAuthConfigService) {}

  isConfigured(): boolean {
    return this.config.isPlatformConfigured('twitter');
  }

  createAuthRequest(state: string): { url: string; codeVerifier: string } {
    const codeVerifier = generateCodeVerifier();
    const challenge = generateCodeChallenge(codeVerifier);
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: this.config.getTwitterClientId()!,
      redirect_uri: this.config.getRedirectUri('twitter'),
      scope: 'tweet.read users.read offline.access',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    });

    return {
      codeVerifier,
      url: `https://twitter.com/i/oauth2/authorize?${params.toString()}`,
    };
  }

  getAuthUrl(state: string): string {
    return this.createAuthRequest(state).url;
  }

  async exchangeCode(
    code: string,
    codeVerifier: string,
  ): Promise<OAuthTokenResult> {
    const token = await this.fetchToken(code, codeVerifier);
    const profile = await this.fetchProfile(token.accessToken);
    return { tokens: token, profile };
  }

  async refreshProfile(token: SocialToken): Promise<SocialProfileData> {
    return this.fetchProfile(token.accessToken);
  }

  private async fetchToken(
    code: string,
    codeVerifier: string,
  ): Promise<SocialToken> {
    const body = new URLSearchParams({
      code,
      grant_type: 'authorization_code',
      client_id: this.config.getTwitterClientId()!,
      redirect_uri: this.config.getRedirectUri('twitter'),
      code_verifier: codeVerifier,
    });

    const credentials = Buffer.from(
      `${this.config.getTwitterClientId()!}:${this.config.getTwitterClientSecret()!}`,
    ).toString('base64');

    const data = await exchangeJson<TwitterTokenResponse>(
      'https://api.twitter.com/2/oauth2/token',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${credentials}`,
        },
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
    const data = await exchangeJson<TwitterUserResponse>(
      'https://api.twitter.com/2/users/me?user.fields=profile_image_url,public_metrics',
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );

    const user = data.data;
    if (!user) {
      throw new Error('X profile could not be loaded.');
    }

    return {
      platformUserId: user.id,
      username: user.username ?? user.id,
      displayName: user.name ?? user.username ?? 'X creator',
      profileUrl: user.username ? `https://x.com/${user.username}` : null,
      avatarUrl: user.profile_image_url ?? null,
      followersCount: user.public_metrics?.followers_count ?? null,
      followingCount: user.public_metrics?.following_count ?? null,
      postsCount: user.public_metrics?.tweet_count ?? null,
    };
  }
}
