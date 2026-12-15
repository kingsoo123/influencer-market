import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { Repository } from 'typeorm';
import { UpdateCreatorSettingsDto } from './dto/update-creator-settings.dto';
import { SigninCreatorDto } from './dto/signin-creator.dto';
import { SignupCreatorDto } from './dto/signup-creator.dto';
import { Creator } from './entities/creator.entity';
import {
  CreatorPreferences,
  DEFAULT_PREFERENCES,
  DEFAULT_SOCIAL_ACCOUNTS,
  SocialAccount,
  SocialAccounts,
  SocialPlatform,
} from './types/creator-settings.types';
import { PublicCreatorListing } from './types/public-creator.types';
import { SocialOAuthService } from './social/social-oauth.service';
import { ProfileImageService } from './profile-image.service';
import { resolveCreatorHandle, defaultCreatorHandle, normalizeProfileImageUrl } from './utils/creator-handle.util';
import { VirtualAccountsService, VirtualAccountView } from '../payments/virtual-accounts.service';
import { PayoutBankService, PayoutBankView } from '../payments/payout-bank.service';
import type { CreatorVerificationView } from './utils/creator-verification.util';

export type CreatorProfile = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  countryCode: string;
  phone: string;
  verified: boolean;
};

export type CreatorSettingsResponse = CreatorProfile & {
  handle: string | null;
  profileImageUrl: string | null;
  bio: string | null;
  niches: string[];
  socialAccounts: SocialAccounts;
  preferences: CreatorPreferences;
  hasBvnOnFile: boolean;
  bvnLast4: string | null;
  payoutBank: PayoutBankView | null;
  verification: CreatorVerificationView;
};

export type AuthResponse = {
  accessToken: string;
  creator: CreatorProfile;
  redirectUrl: string;
  virtualAccount?: VirtualAccountView;
};

@Injectable()
export class CreatorsService {
  private readonly dashboardPath = '/creators/dashboard';

  constructor(
    @InjectRepository(Creator)
    private readonly creatorsRepository: Repository<Creator>,
    private readonly jwtService: JwtService,
    private readonly socialOAuthService: SocialOAuthService,
    private readonly profileImageService: ProfileImageService,
    private readonly virtualAccountsService: VirtualAccountsService,
    private readonly payoutBankService: PayoutBankService,
  ) {}

  async signup(dto: SignupCreatorDto): Promise<AuthResponse> {
    const existing = await this.creatorsRepository.findOne({
      where: { email: dto.email.toLowerCase() },
    });

    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const creator = this.creatorsRepository.create({
      firstName: dto.firstName.trim(),
      lastName: dto.lastName.trim(),
      email: dto.email.toLowerCase(),
      countryCode: dto.countryCode.toUpperCase(),
      phone: dto.phone.replace(/\s/g, ''),
      passwordHash,
      bvn: dto.bvn.replace(/\D/g, ''),
      handle: defaultCreatorHandle(dto.firstName),
      socialAccounts: { ...DEFAULT_SOCIAL_ACCOUNTS },
      preferences: { ...DEFAULT_PREFERENCES },
      niches: [],
    });

    const saved = await this.creatorsRepository.save(creator);

    let virtualAccount: VirtualAccountView | undefined;
    try {
      virtualAccount = await this.virtualAccountsService.provisionForCreator(
        saved,
        dto.bvn,
      );
    } catch {
      virtualAccount = await this.virtualAccountsService.getForCreator(saved);
    }

    const syncedCreator =
      (await this.creatorsRepository.findOne({ where: { id: saved.id } })) ??
      saved;

    return this.buildAuthResponse(syncedCreator, virtualAccount);
  }

  async signin(dto: SigninCreatorDto): Promise<AuthResponse> {
    const creator = await this.creatorsRepository.findOne({
      where: { email: dto.email.toLowerCase() },
    });

    if (!creator) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordMatches = await bcrypt.compare(
      dto.password,
      creator.passwordHash,
    );

    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const syncedCreator = await this.virtualAccountsService.syncCreatorVerifiedFlag(
      creator.id,
    );

    return this.buildAuthResponse(syncedCreator);
  }

  signout() {
    return { message: 'Signed out successfully' };
  }

  findById(id: string): Promise<Creator | null> {
    return this.creatorsRepository.findOne({ where: { id } });
  }

  async getSettings(creator: Creator): Promise<CreatorSettingsResponse> {
    const syncedCreator = await this.virtualAccountsService.syncCreatorVerifiedFlag(
      creator.id,
    );

    return this.toSettingsResponse(syncedCreator);
  }

  async updateSettings(
    creator: Creator,
    dto: UpdateCreatorSettingsDto,
  ): Promise<CreatorSettingsResponse> {
    if (dto.handle !== undefined) {
      const value = dto.handle.trim().replace(/^@/, '');
      creator.handle = value || defaultCreatorHandle(creator.firstName);
    }

    if (dto.bio !== undefined) {
      creator.bio = dto.bio.trim() || null;
    }

    if (dto.niches !== undefined) {
      creator.niches = this.normalizeNiches(dto.niches);
    }

    if (dto.preferences) {
      creator.preferences = {
        ...this.normalizePreferences(creator.preferences),
        ...dto.preferences,
      };
    }

    if (dto.bvn !== undefined) {
      const normalizedBvn = dto.bvn.replace(/\D/g, '');
      if (!/^[1-9]\d{10}$/.test(normalizedBvn)) {
        throw new BadRequestException(
          'BVN must be exactly 11 digits and cannot start with 0.',
        );
      }
      creator.bvn = normalizedBvn;
    }

    const saved = await this.creatorsRepository.save(creator);
    const syncedCreator = await this.virtualAccountsService.syncCreatorVerifiedFlag(
      saved.id,
    );

    return this.toSettingsResponse(syncedCreator);
  }

  async updateProfileImage(
    creator: Creator,
    file: Express.Multer.File,
  ): Promise<CreatorSettingsResponse> {
    const profileImageUrl = await this.profileImageService.saveProfileImage(
      creator,
      file,
    );

    creator.profileImageUrl = profileImageUrl;
    const saved = await this.creatorsRepository.save(creator);
    const syncedCreator = await this.virtualAccountsService.syncCreatorVerifiedFlag(
      saved.id,
    );

    return this.toSettingsResponse(syncedCreator);
  }

  async discoverCreators(): Promise<PublicCreatorListing[]> {
    const creators = await this.creatorsRepository.find({
      order: { createdAt: 'DESC' },
    });

    return creators
      .filter((creator) => this.isDiscoverable(creator))
      .map((creator) => this.toPublicListing(creator));
  }

  async discoverCreator(id: string): Promise<PublicCreatorListing> {
    const creator = await this.creatorsRepository.findOne({ where: { id } });

    if (!creator || !this.isDiscoverable(creator)) {
      throw new NotFoundException('Creator not found.');
    }

    return this.toPublicListing(creator);
  }

  private isDiscoverable(creator: Creator): boolean {
    return this.normalizePreferences(creator.preferences).profilePublic;
  }

  private toPublicListing(creator: Creator): PublicCreatorListing {
    const socialAccounts = this.socialOAuthService.normalizeSocialAccounts(
      creator.socialAccounts,
    );

    return {
      id: creator.id,
      handle: resolveCreatorHandle(creator.firstName, creator.handle),
      profileImageUrl: normalizeProfileImageUrl(creator.profileImageUrl),
      bio: creator.bio,
      niches: this.normalizeNiches(creator.niches),
      verified: creator.verified,
      countryCode: creator.countryCode,
      socialAccounts: this.toPublicSocialAccounts(socialAccounts),
      createdAt: creator.createdAt.toISOString(),
    };
  }

  private toPublicSocialAccounts(accounts: SocialAccounts) {
    const publicAccounts: PublicCreatorListing['socialAccounts'] = {};

    for (const platform of Object.keys(accounts) as SocialPlatform[]) {
      const account = accounts[platform];
      if (!account?.connected) continue;

      publicAccounts[platform] = this.toPublicSocialAccount(account);
    }

    return publicAccounts;
  }

  private toPublicSocialAccount(account: SocialAccount) {
    return {
      username: account.username,
      displayName: account.displayName ?? null,
      profileUrl: account.profileUrl ?? null,
      avatarUrl: account.avatarUrl ?? null,
      connected: true,
      followersCount: account.followersCount ?? null,
      followingCount: account.followingCount ?? null,
      postsCount: account.postsCount ?? null,
      viewsCount: account.viewsCount ?? null,
      connectionType: account.connectionType ?? 'oauth',
    };
  }

  private buildAuthResponse(
    creator: Creator,
    virtualAccount?: VirtualAccountView,
  ): AuthResponse {
    const profile = this.toProfile(creator);
    const accessToken = this.jwtService.sign({
      sub: creator.id,
      email: creator.email,
    });

    return {
      accessToken,
      creator: profile,
      redirectUrl: this.dashboardPath,
      ...(virtualAccount ? { virtualAccount } : {}),
    };
  }

  private toProfile(creator: Creator): CreatorProfile {
    return {
      id: creator.id,
      firstName: creator.firstName,
      lastName: creator.lastName,
      email: creator.email,
      countryCode: creator.countryCode,
      phone: creator.phone,
      verified: creator.verified,
    };
  }

  private async toSettingsResponse(
    creator: Creator,
  ): Promise<CreatorSettingsResponse> {
    const bvnMeta = this.getBvnMetadata(creator);
    const verification =
      await this.virtualAccountsService.getCreatorVerificationView(creator);

    return {
      ...this.toProfile(creator),
      handle: resolveCreatorHandle(creator.firstName, creator.handle),
      profileImageUrl: normalizeProfileImageUrl(creator.profileImageUrl),
      bio: creator.bio,
      niches: this.normalizeNiches(creator.niches),
      socialAccounts: this.socialOAuthService.normalizeSocialAccounts(
        creator.socialAccounts,
      ),
      preferences: this.normalizePreferences(creator.preferences),
      hasBvnOnFile: bvnMeta.hasBvnOnFile,
      bvnLast4: bvnMeta.bvnLast4,
      payoutBank: this.payoutBankService.toPayoutBankView(creator),
      verification,
    };
  }

  private getBvnMetadata(creator: Creator): {
    hasBvnOnFile: boolean;
    bvnLast4: string | null;
  } {
    const normalized = (creator.bvn ?? '').replace(/\D/g, '');
    const hasBvnOnFile = /^[1-9]\d{10}$/.test(normalized);

    return {
      hasBvnOnFile,
      bvnLast4: hasBvnOnFile ? normalized.slice(-4) : null,
    };
  }

  private normalizePreferences(
    preferences?: CreatorPreferences | null,
  ): CreatorPreferences {
    return {
      ...DEFAULT_PREFERENCES,
      ...preferences,
    };
  }

  private normalizeNiches(niches?: string[] | null): string[] {
    if (!niches?.length) {
      return [];
    }

    const seen = new Set<string>();
    const normalized: string[] = [];

    for (const niche of niches) {
      const value = niche.trim();
      if (!value || seen.has(value.toLowerCase())) continue;
      seen.add(value.toLowerCase());
      normalized.push(value);
    }

    return normalized.slice(0, 5);
  }
}
