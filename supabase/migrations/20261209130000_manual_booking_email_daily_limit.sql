-- Daily cap on manual bookings that email a customer, per plan.
--
-- Why: Free now includes booking (20261209120000), so anyone can sign up and add
-- manual bookings from the dashboard. Each one with a customer email sends a
-- Nandzz-branded booking email to that address, which makes manual bookings a
-- spam vector. The cap only counts owner-created bookings WITH an email
-- (create_booking_tx stores a missing email as ''), so owners can keep adding
-- bookings without an email, and walk-ins are never blocked.
--
-- `subscription_plans.manual_email_daily_limit` (null ⇒ unlimited) is a rolling
-- 24 hours. Free: 20. Paid plans stay unlimited. Demo profiles are exempt.

alter table public.subscription_plans
  add column if not exists manual_email_daily_limit int
    check (manual_email_daily_limit is null or manual_email_daily_limit >= 0);

update public.subscription_plans
   set manual_email_daily_limit = 20
 where slug = 'free';

create index if not exists idx_widget_bookings_owner_manual_created
  on public.widget_bookings(owner_user_id, created_at)
  where created_by_user_id is not distinct from owner_user_id and customer_email <> '';

create or replace function public.widget_bookings_enforce_manual_email_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit int;
  v_used  int;
begin
  -- Only the owner's own (dashboard) bookings that will email a customer.
  if new.created_by_user_id is distinct from new.owner_user_id
     or coalesce(new.customer_email, '') = '' then
    return new;
  end if;

  select case when p.is_demo then null else sp.manual_email_daily_limit end
    into v_limit
    from public.profiles p
    left join public.subscription_plans sp on sp.slug = p.plan_slug
   where p.id = new.owner_user_id;

  if v_limit is null then
    return new;
  end if;

  select count(*)::int
    into v_used
    from public.widget_bookings b
   where b.owner_user_id = new.owner_user_id
     and b.created_by_user_id is not distinct from b.owner_user_id
     and b.customer_email <> ''
     and b.created_at >= now() - interval '24 hours';

  if v_used >= v_limit then
    raise exception 'DAILY_MANUAL_EMAIL_LIMIT' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.widget_bookings_enforce_manual_email_limit() from public, anon, authenticated;

drop trigger if exists widget_bookings_enforce_manual_email_limit on public.widget_bookings;
create trigger widget_bookings_enforce_manual_email_limit
  before insert on public.widget_bookings
  for each row execute function public.widget_bookings_enforce_manual_email_limit();
