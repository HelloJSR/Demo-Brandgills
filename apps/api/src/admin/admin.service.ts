import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service.js';
import type { AccountStatus, Profile } from '../common/types.js';

type Transition = { action: string; from: AccountStatus[]; to: AccountStatus };

const TRANSITIONS: Record<string, Transition> = {
  approve: { action: 'approve', from: ['pending_approval'], to: 'active' },
  reject: { action: 'reject', from: ['pending_approval'], to: 'rejected' },
  suspend: { action: 'suspend', from: ['active'], to: 'suspended' },
  reactivate: {
    action: 'reactivate',
    from: ['suspended', 'rejected', 'deactivated'],
    to: 'active',
  },
  deactivate: { action: 'deactivate', from: ['active'], to: 'deactivated' },
};

@Injectable()
export class AdminService {
  constructor(private readonly supabase: SupabaseService) {}

  async listUsers(status?: AccountStatus) {
    let query = this.supabase.admin.from('profiles').select('*').order('created_at', {
      ascending: false,
    });
    if (status) query = query.eq('status', status);
    const { data, error } = await query;
    if (error) throw new BadRequestException(error.message);
    return data as Profile[];
  }

  async applyTransition(
    targetUserId: string,
    action: keyof typeof TRANSITIONS,
    adminId: string,
    notes?: string,
  ) {
    const transition = TRANSITIONS[action];
    const { data: target, error: fetchError } = await this.supabase.admin
      .from('profiles')
      .select('*')
      .eq('id', targetUserId)
      .single<Profile>();
    if (fetchError || !target) throw new NotFoundException('User not found');

    if (!transition.from.includes(target.status)) {
      throw new BadRequestException(
        `Cannot ${action} a user with status "${target.status}" (expected one of: ${transition.from.join(', ')})`,
      );
    }

    const { data: updated, error: updateError } = await this.supabase.admin
      .from('profiles')
      .update({ status: transition.to })
      .eq('id', targetUserId)
      .select('*')
      .single<Profile>();
    if (updateError || !updated) throw new BadRequestException(updateError?.message ?? 'Update failed');

    await this.supabase.admin.from('admin_audit_log').insert({
      admin_id: adminId,
      action,
      target_user_id: targetUserId,
      notes: notes ?? null,
    });

    return updated;
  }
}
