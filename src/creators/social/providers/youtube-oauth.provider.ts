import { Injectable } from '@nestjs/common';
import {
  OAuthTokenResult,
  SocialProfileData,
  SocialToken,
} from '../../types/creator-settings.types';
import { SocialOAuthConfigService } from '../social-oauth-config.service';
import { exchangeJson } from '../social-oauth.utils';

type GoogleTokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
};

type YouTubeChannelResponse = {
  items?: Array<{
    id: string;
    snippet?: {
      title?: string;
      customUrl?: string;
      thumbnails?: { default?: { url?: string } };
    };
    statistics?: {
      subscriberCount?: string;
      videoCount?: string;
      viewCount?: string;
    };
  }>;
};

@Injectable()
export class YoutubeOAuthProvider {
  constructor(private readonly config: SocialOAuthConfigService) {}

  isConfigured(): boolean {
    return this.config.isPlatformConfigured('youtube');
  }

  getAuthUrl(state: string): string {
    const params = new URLSearchParams({
      client_id: this.config.getGoogleClientId()!,
      redirect_uri: this.config.getRedirectUri('youtube'),
      response_type: 'code',
      scope: [
        'https://www.googleapis.com/auth/youtube.readonly',
        'https://www.googleapis.com/auth/userinfo.profile',
      ].join(' '),
      access_type: 'offline',
      prompt: 'consent',
      state,
    });

    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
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
      code,
      client_id: this.config.getGoogleClientId()!,
      client_secret: this.config.getGoogleClientSecret()!,
      redirect_uri: this.config.getRedirectUri('youtube'),
      grant_type: 'authorization_code',
    });

    const data = await exchangeJson<GoogleTokenResponse>(
      'https://oauth2.googleapis.com/token',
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
    const params = new URLSearchParams({
      part: 'snippet,statistics',
      mine: 'true',
    });

    const data = await exchangeJson<YouTubeChannelResponse>(
      `https://www.googleapis.com/youtube/v3/channels?${params.toString()}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );

    const channel = data.items?.[0];
    if (!channel) {
      throw new Error('No YouTube channel found for this Google account.');
    }

    const customUrl = channel.snippet?.customUrl?.replace(/^@/, '') ?? channel.id;

    return {
      platformUserId: channel.id,
      username: customUrl,
      displayName: channel.snippet?.title ?? customUrl,
      profileUrl: `https://www.youtube.com/${channel.snippet?.customUrl ?? `channel/${channel.id}`}`,
      avatarUrl: channel.snippet?.thumbnails?.default?.url ?? null,
      followersCount: Number(channel.statistics?.subscriberCount ?? 0),
      postsCount: Number(channel.statistics?.videoCount ?? 0),
      viewsCount: Number(channel.statistics?.viewCount ?? 0),
    };
  }
}
