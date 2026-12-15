import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { BusinessesService } from '../businesses.service';

type BusinessJwtPayload = {
  sub: string;
  email: string;
  accountType: 'business';
};

@Injectable()
export class BusinessJwtStrategy extends PassportStrategy(
  Strategy,
  'jwt-business',
) {
  constructor(
    config: ConfigService,
    private readonly businessesService: BusinessesService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
    });
  }

  async validate(payload: BusinessJwtPayload) {
    if (payload.accountType !== 'business') {
      throw new UnauthorizedException();
    }

    const business = await this.businessesService.findById(payload.sub);

    if (!business) {
      throw new UnauthorizedException();
    }

    return business;
  }
}
