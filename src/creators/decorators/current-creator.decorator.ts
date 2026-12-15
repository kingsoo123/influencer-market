import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Creator } from '../entities/creator.entity';

export const CurrentCreator = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Creator => {
    const request = ctx.switchToHttp().getRequest<{ user: Creator }>();
    return request.user;
  },
);
