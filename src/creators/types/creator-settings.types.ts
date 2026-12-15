export type SocialPlatform =
  | 'instagram'
  | 'youtube'
  | 'tiktok'
  | 'twitter'
  | 'linkedin';

export const MANUAL_SOCIAL_PLATFORMS: SocialPlatform[] = ['twitter'];

export function isManualSocialPlatform(platform: SocialPlatform): boolean {
  return MANUAL_SOCIAL_PLATFORMS.includes(platform);
}

export type SocialAccount = {
  username: string;
  displayName?: string | null;
  profileUrl?: string | null;
  avatarUrl?: string | null;
  connected: boolean;
  connectedAt?: string | null;
  followersCount?: number | null;
  followingCount?: number | null;
  postsCount?: number | null;
  viewsCount?: number | null;
  statsUpdatedAt?: string | null;
  connectionType?: 'oauth' | 'manual';
};

export type SocialAccounts = Partial<Record<SocialPlatform, SocialAccount>>;

export type SocialToken = {
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: string | null;
};

export type SocialTokens = Partial<Record<SocialPlatform, SocialToken>>;

export type CreatorPreferences = {
  emailNotifications: boolean;
  campaignAlerts: boolean;
  messageAlerts: boolean;
  profilePublic: boolean;
  showEarnings: boolean;
};

export const DEFAULT_SOCIAL_ACCOUNT: SocialAccount = {
  username: '',
  displayName: null,
  profileUrl: null,
  avatarUrl: null,
  connected: false,
  connectedAt: null,
  followersCount: null,
  followingCount: null,
  postsCount: null,
  viewsCount: null,
  statsUpdatedAt: null,
  connectionType: 'oauth',
};

export const DEFAULT_SOCIAL_ACCOUNTS: SocialAccounts = {
  instagram: { ...DEFAULT_SOCIAL_ACCOUNT },
  youtube: { ...DEFAULT_SOCIAL_ACCOUNT },
  tiktok: { ...DEFAULT_SOCIAL_ACCOUNT },
  twitter: { ...DEFAULT_SOCIAL_ACCOUNT },
  linkedin: { ...DEFAULT_SOCIAL_ACCOUNT },
};

export const DEFAULT_PREFERENCES: CreatorPreferences = {
  emailNotifications: true,
  campaignAlerts: true,
  messageAlerts: true,
  profilePublic: true,
  showEarnings: false,
};

export type SocialProfileData = {
  platformUserId: string;
  username: string;
  displayName?: string | null;
  profileUrl?: string | null;
  avatarUrl?: string | null;
  followersCount?: number | null;
  followingCount?: number | null;
  postsCount?: number | null;
  viewsCount?: number | null;
};

export type OAuthTokenResult = {
  tokens: SocialToken;
  profile: SocialProfileData;
};
