import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { SupabaseService } from '../supabase/supabase.service.js';
import type { Profile } from '../common/types.js';

export interface AuthenticatedRequest extends Request {
  authUser: { id: string; email?: string };
  profile: Profile;
}

// Verifies the bearer token against Supabase Auth, then loads the caller's
// profile (role + status) via the service-role client so RolesGuard can
// check it without re-querying. Every protected route goes through this.
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly supabase: SupabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = request.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) throw new UnauthorizedException('Missing bearer token');

    const { data, error } = await this.supabase.anon.auth.getUser(token);
    if (error || !data.user) throw new UnauthorizedException('Invalid or expired session');

    const { data: profile, error: profileError } = await this.supabase.admin
      .from('profiles')
      .select('*')
      .eq('id', data.user.id)
      .single();
    if (profileError || !profile) {
      throw new UnauthorizedException('No profile found for this account');
    }

    request.authUser = { id: data.user.id, email: data.user.email };
    request.profile = profile as Profile;
    return true;
  }
}
