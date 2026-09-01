import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class SupabaseService {
  // Verifies user JWTs against the Supabase auth server. Never used to bypass RLS.
  public readonly anon: SupabaseClient;
  // Service-role client. Bypasses RLS — only ever used from guards/admin
  // endpoints after the caller's role has already been checked.
  public readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    const url = config.getOrThrow<string>('NEXT_PUBLIC_SUPABASE_URL');
    this.anon = createClient(url, config.getOrThrow<string>('NEXT_PUBLIC_SUPABASE_ANON_KEY'));
    this.admin = createClient(url, config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
}
