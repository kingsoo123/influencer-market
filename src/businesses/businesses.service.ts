import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { Repository } from 'typeorm';
import { SigninBusinessDto } from './dto/signin-business.dto';
import { SignupBusinessDto } from './dto/signup-business.dto';
import { Business } from './entities/business.entity';
import { BusinessSettingsService } from './business-settings.service';

export type BusinessProfile = {
  id: string;
  companyName: string;
  contactFirstName: string;
  contactLastName: string;
  email: string;
  countryCode: string;
  phone: string;
  verified: boolean;
};

export type BusinessAuthResponse = {
  accessToken: string;
  business: BusinessProfile;
  redirectUrl: string;
};

@Injectable()
export class BusinessesService {
  private readonly dashboardPath = '/businesses/dashboard';

  constructor(
    @InjectRepository(Business)
    private readonly businessesRepository: Repository<Business>,
    private readonly jwtService: JwtService,
    private readonly businessSettingsService: BusinessSettingsService,
  ) {}

  async signup(dto: SignupBusinessDto): Promise<BusinessAuthResponse> {
    const existing = await this.businessesRepository.findOne({
      where: { email: dto.email.toLowerCase() },
    });

    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const business = this.businessesRepository.create({
      companyName: dto.companyName.trim(),
      contactFirstName: dto.contactFirstName.trim(),
      contactLastName: dto.contactLastName.trim(),
      email: dto.email.toLowerCase(),
      countryCode: dto.countryCode.toUpperCase(),
      phone: dto.phone.replace(/\s/g, ''),
      passwordHash,
    });

    const saved = await this.businessesRepository.save(business);
    return this.buildAuthResponse(saved);
  }

  async signin(dto: SigninBusinessDto): Promise<BusinessAuthResponse> {
    const business = await this.businessesRepository.findOne({
      where: { email: dto.email.toLowerCase() },
    });

    if (!business) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordMatches = await bcrypt.compare(
      dto.password,
      business.passwordHash,
    );

    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const synced = await this.businessSettingsService.refreshVerificationState(
      business.id,
    );

    return this.buildAuthResponse(synced);
  }

  signout() {
    return { message: 'Signed out successfully' };
  }

  findById(id: string): Promise<Business | null> {
    return this.businessesRepository.findOne({ where: { id } });
  }

  toProfile(business: Business): BusinessProfile {
    return {
      id: business.id,
      companyName: business.companyName,
      contactFirstName: business.contactFirstName,
      contactLastName: business.contactLastName,
      email: business.email,
      countryCode: business.countryCode,
      phone: business.phone,
      verified: business.verified,
    };
  }

  private buildAuthResponse(business: Business): BusinessAuthResponse {
    const accessToken = this.jwtService.sign({
      sub: business.id,
      email: business.email,
      accountType: 'business',
    });

    return {
      accessToken,
      business: this.toProfile(business),
      redirectUrl: this.dashboardPath,
    };
  }
}
