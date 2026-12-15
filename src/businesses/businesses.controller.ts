import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { BusinessJwtAuthGuard } from './auth/business-jwt-auth.guard';
import { BusinessesService } from './businesses.service';
import { CurrentBusiness } from './decorators/current-business.decorator';
import { SigninBusinessDto } from './dto/signin-business.dto';
import { SignupBusinessDto } from './dto/signup-business.dto';
import { Business } from './entities/business.entity';

@Controller('businesses')
export class BusinessesController {
  constructor(private readonly businessesService: BusinessesService) {}

  @Post('signup')
  signup(@Body() dto: SignupBusinessDto) {
    return this.businessesService.signup(dto);
  }

  @Post('signin')
  signin(@Body() dto: SigninBusinessDto) {
    return this.businessesService.signin(dto);
  }

  @Post('signout')
  signout() {
    return this.businessesService.signout();
  }

  @Get('me')
  @UseGuards(BusinessJwtAuthGuard)
  getProfile(@CurrentBusiness() business: Business) {
    return this.businessesService.toProfile(business);
  }
}
