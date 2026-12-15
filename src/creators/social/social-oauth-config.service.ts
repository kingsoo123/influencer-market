import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SocialPlatform } from '../types/creator-settings.types';

@Injectable()
export class SocialOAuthConfigService {
  constructor(private readonly config: ConfigService) {}

  get backendUrl(): string {
    return this.config.get<string>('BACKEND_URL', 'http://localhost:3001');
  }

  get frontendUrl(): string {
    return this.config.get<string>('FRONTEND_URL', 'http://localhost:3000');
  }

  getRedirectUri(platform: SocialPlatform): string {
    return `${this.backendUrl}/creators/social/${platform}/callback`;
  }

  getGoogleClientId(): string | undefined {
    return this.config.get<string>('GOOGLE_CLIENT_ID');
  }

  getGoogleClientSecret(): string | undefined {
    return this.config.get<string>('GOOGLE_CLIENT_SECRET');
  }

  getMetaAppId(): string | undefined {
    return this.config.get<string>('META_APP_ID');
  }

  getMetaAppSecret(): string | undefined {
    return this.config.get<string>('META_APP_SECRET');
  }

  getTikTokClientKey(): string | undefined {
    return this.config.get<string>('TIKTOK_CLIENT_KEY');
  }

  getTikTokClientSecret(): string | undefined {
    return this.config.get<string>('TIKTOK_CLIENT_SECRET');
  }

  getTwitterClientId(): string | undefined {
    return this.config.get<string>('TWITTER_CLIENT_ID');
  }

  getTwitterClientSecret(): string | undefined {
    return this.config.get<string>('TWITTER_CLIENT_SECRET');
  }

  getLinkedInClientId(): string | undefined {
    return this.config.get<string>('LINKEDIN_CLIENT_ID');
  }

  getLinkedInClientSecret(): string | undefined {
    return this.config.get<string>('LINKEDIN_CLIENT_SECRET');
  }

  isPlatformConfigured(platform: SocialPlatform): boolean {
    switch (platform) {
      case 'youtube':
        return !!(this.getGoogleClientId() && this.getGoogleClientSecret());
      case 'instagram':
        return !!(this.getMetaAppId() && this.getMetaAppSecret());
      case 'tiktok':
        return !!(this.getTikTokClientKey() && this.getTikTokClientSecret());
      case 'twitter':
        return !!(this.getTwitterClientId() && this.getTwitterClientSecret());
      case 'linkedin':
        return !!(this.getLinkedInClientId() && this.getLinkedInClientSecret());
      default:
        return false;
    }
  }
}
