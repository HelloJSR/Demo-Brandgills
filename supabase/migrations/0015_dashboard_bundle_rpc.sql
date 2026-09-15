-- Bundles the creator dashboard's initial parallel read (10 separate
-- PostgREST round-trips in apps/web/src/app/creator/dashboard/data.ts) into
-- a single RPC call, cutting per-navigation network round-trips.
--
-- No `security definer` — this runs as SECURITY INVOKER (the default for a
-- plain `language sql` function), so it executes with the calling user's
-- own role and every table's RLS policies still apply exactly as they do
-- for the individual queries it replaces. This is a read-batching
-- optimization, not a privilege change.
create or replace function public.get_creator_dashboard_bundle(
  p_profile_id uuid,
  p_start_of_month timestamptz,
  p_start_of_last_month timestamptz,
  p_today date
)
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'creatorProfile', (
      select to_jsonb(cp) from public.creator_profiles cp
      where cp.profile_id = p_profile_id
      limit 1
    ),
    'socialAccounts', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'platform', platform, 'followers', followers,
        'engagement', engagement, 'connected', connected
      )), '[]'::jsonb)
      from public.social_accounts
      where creator_id = p_profile_id
    ),
    'portfolioCount', (
      select count(*) from public.portfolio_items where creator_id = p_profile_id
    ),
    'servicesCount', (
      select count(*) from public.creator_services where creator_id = p_profile_id
    ),
    'collaborations', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'campaign_id', campaign_id, 'brand_id', brand_id,
        'stage', stage, 'amount', amount, 'deadline', deadline
      )), '[]'::jsonb)
      from public.collaborations
      where creator_id = p_profile_id
    ),
    'walletTx', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'type', type, 'amount', amount, 'direction', direction
      )), '[]'::jsonb)
      from public.wallet_transactions
      where profile_id = p_profile_id and created_at >= p_start_of_month
    ),
    'walletTxLastMonth', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'amount', amount, 'direction', direction
      )), '[]'::jsonb)
      from public.wallet_transactions
      where profile_id = p_profile_id
        and created_at >= p_start_of_last_month
        and created_at < p_start_of_month
    ),
    'reviews', (
      select coalesce(jsonb_agg(jsonb_build_object('rating', rating)), '[]'::jsonb)
      from public.reviews
      where reviewee_id = p_profile_id
    ),
    'calendarEvents', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'event_date', event_date, 'title', title, 'event_type', event_type
      ) order by event_date asc), '[]'::jsonb)
      from (
        select event_date, title, event_type
        from public.calendar_events
        where profile_id = p_profile_id and event_date >= p_today
        order by event_date asc
        limit 5
      ) e
    ),
    'notifications', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'category', category, 'title', title, 'sub', sub, 'created_at', created_at
      ) order by created_at desc), '[]'::jsonb)
      from (
        select id, category, title, sub, created_at
        from public.notifications
        where profile_id = p_profile_id
        order by created_at desc
        limit 4
      ) n
    )
  );
$$;

grant execute on function public.get_creator_dashboard_bundle(uuid, timestamptz, timestamptz, date) to authenticated;
