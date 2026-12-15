import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BusinessesModule } from '../businesses/businesses.module';
import { PaymentsModule } from '../payments/payments.module';
import { JwtStrategy } from './auth/jwt.strategy';
import { CreatorsController } from './creators.controller';
import { CreatorsService } from './creators.service';
import { Creator } from './entities/creator.entity';
import { InstagramOAuthProvider } from './social/providers/instagram-oauth.provider';
import { LinkedInOAuthProvider } from './social/providers/linkedin-oauth.provider';
import { TikTokOAuthProvider } from './social/providers/tiktok-oauth.provider';
import { TwitterOAuthProvider } from './social/providers/twitter-oauth.provider';
import { YoutubeOAuthProvider } from './social/providers/youtube-oauth.provider';
import { SocialOAuthConfigService } from './social/social-oauth-config.service';
import { ProfileImageService } from './profile-image.service';
import { SocialOAuthService } from './social/social-oauth.service';

@Module({
  imports: [
    BusinessesModule,
    PaymentsModule,
    TypeOrmModule.forFeature([Creator]),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: config.get<string>('JWT_EXPIRES_IN', '7d') as `${number}d`,
        },
      }),
    }),
  ],
  controllers: [CreatorsController],
  providers: [
    CreatorsService,
    JwtStrategy,
    ProfileImageService,
    SocialOAuthService,
    SocialOAuthConfigService,
    YoutubeOAuthProvider,
    InstagramOAuthProvider,
    TikTokOAuthProvider,
    TwitterOAuthProvider,
    LinkedInOAuthProvider,
  ],
})
export class CreatorsModule {}
