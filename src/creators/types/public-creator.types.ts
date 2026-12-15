import { SocialAccount, SocialPlatform } from './creator-settings.types';

export type PublicSocialAccount = Pick<
  SocialAccount,
  | 'username'
  | 'displayName'
  | 'profileUrl'
  | 'avatarUrl'
  | 'connected'
  | 'followersCount'
  | 'followingCount'
  | 'postsCount'
  | 'viewsCount'
  | 'connectionType'
>;

export type PublicSocialAccounts = Partial<
  Record<SocialPlatform, PublicSocialAccount>
>;

export type PublicCreatorListing = {
  id: string;
  handle: string;
  profileImageUrl: string | null;
  bio: string | null;
  niches: string[];
  verified: boolean;
  countryCode: string;
  socialAccounts: PublicSocialAccounts;
  createdAt: string;
};
