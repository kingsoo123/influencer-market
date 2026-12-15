import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class AdminApiKeyGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const adminKey = this.config.get<string>('ADMIN_API_KEY')?.trim();
    if (!adminKey) {
      throw new UnauthorizedException('Admin API is not configured.');
    }

    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined> }>();
    const provided =
      request.headers['x-admin-api-key'] ?? request.headers['X-Admin-Api-Key'];

    if (!provided || provided !== adminKey) {
      throw new UnauthorizedException('Invalid admin API key.');
    }

    return true;
  }
}
