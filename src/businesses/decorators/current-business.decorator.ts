import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Business } from '../entities/business.entity';

export const CurrentBusiness = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Business => {
    const request = ctx.switchToHttp().getRequest<{ user: Business }>();
    return request.user;
  },
);
