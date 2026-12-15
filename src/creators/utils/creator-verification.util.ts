import { Creator } from '../entities/creator.entity';

export type CreatorVerificationRequirements = {
  profileComplete: boolean;
  virtualAccountActive: boolean;
  payoutBankSaved: boolean;
  socialConnected: boolean;
};

export type CreatorVerificationView = {
  status: 'pending' | 'verified';
  requirements: CreatorVerificationRequirements;
};

export function isCreatorProfileComplete(creator: Creator): boolean {
  const bio = (creator.bio ?? '').trim();
  const hasBio = bio.length >= 10;
  const hasNiches = (creator.niches ?? []).length > 0;
  const hasProfileImage = Boolean(creator.profileImageUrl?.trim());
  const hasHandle = Boolean(creator.handle?.trim());

  return hasBio && hasNiches && hasProfileImage && hasHandle;
}

export function hasCreatorConnectedSocial(creator: Creator): boolean {
  const accounts = creator.socialAccounts ?? {};

  return Object.values(accounts).some(
    (account) => account?.connected && Boolean(account.username?.trim()),
  );
}

export function hasCreatorPayoutBank(creator: Creator): boolean {
  return Boolean(
    creator.payoutBankVerifiedAt &&
      creator.payoutBankCode &&
      creator.payoutAccountNumber &&
      creator.payoutAccountName,
  );
}

export function computeCreatorVerified(
  creator: Creator,
  hasActiveVirtualAccount: boolean,
): boolean {
  return Boolean(
    hasActiveVirtualAccount &&
      hasCreatorPayoutBank(creator) &&
      isCreatorProfileComplete(creator),
  );
}

export function buildCreatorVerificationView(
  creator: Creator,
  hasActiveVirtualAccount: boolean,
): CreatorVerificationView {
  const requirements: CreatorVerificationRequirements = {
    profileComplete: isCreatorProfileComplete(creator),
    virtualAccountActive: hasActiveVirtualAccount,
    payoutBankSaved: hasCreatorPayoutBank(creator),
    socialConnected: hasCreatorConnectedSocial(creator),
  };

  return {
    status: computeCreatorVerified(creator, hasActiveVirtualAccount)
      ? 'verified'
      : 'pending',
    requirements,
  };
}
