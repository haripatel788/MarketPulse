
create table if not exists public.profiles (
  id uuid references auth.users on delete cascade primary key,
  email text,
  display_name text,
  tier text not null default 'free' check (tier in ('free', 'pro', 'admin')),
  forecasts_today int not null default 0,
  forecasts_today_reset date,
  chat_messages_today int not null default 0,
  chat_reset date,
  created_at timestamptz not null default now(),
  last_active timestamptz default now()
);

create table if not exists public.watchlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  symbol text not null,
  added_at timestamptz not null default now(),
  unique (user_id, symbol)
);

create table if not exists public.forecasts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  symbol text not null,
  horizon int not null,
  last_close double precision,
  predicted_prices double precision[] not null,
  predicted_dates text[] not null,
  model_mae double precision,
  actual_close double precision,
  accuracy_pct double precision,
  created_at timestamptz not null default now()
);

create table if not exists public.chat_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  messages jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  symbol text not null,
  condition text check (condition in ('above', 'below', 'move_pct')),
  threshold double precision not null,
  active boolean not null default true,
  triggered_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.portfolios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  symbol text not null,
  shares double precision,
  avg_cost double precision,
  added_at timestamptz not null default now()
);

create table if not exists public.admin_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

insert into public.admin_settings (key, value) values
  ('rate_limits', '{"public": 3, "free": 15, "pro": 999}'),
  ('max_horizon', '{"public": 7, "free": 14, "pro": 30}'),
  ('chatbot_system_prompt', '"You are a financial analyst assistant for MarketPulse."'),
  ('kill_switch', '{"enabled": false, "reason": ""}'),
  ('disabled_tickers', '[]')
on conflict (key) do nothing;

create table if not exists public.flagged_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id),
  session_id uuid references public.chat_sessions(id),
  reason text,
  reviewed boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  message text not null,
  active boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz
);

alter table public.profiles add column if not exists display_name text;

alter table public.profiles enable row level security;
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id);

-- Prevent authenticated/anon clients from modifying privileged columns via PostgREST.
create or replace function public.protect_profile_privileged_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon') then
    if new.tier is distinct from old.tier
       or new.forecasts_today is distinct from old.forecasts_today
       or new.forecasts_today_reset is distinct from old.forecasts_today_reset
       or new.chat_messages_today is distinct from old.chat_messages_today
       or new.chat_reset is distinct from old.chat_reset
       or new.email is distinct from old.email then
      raise exception 'Insufficient privileges to modify protected profile fields';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_privileged_fields on public.profiles;
create trigger trg_protect_profile_privileged_fields
  before update on public.profiles
  for each row execute function public.protect_profile_privileged_fields();

alter table public.watchlists enable row level security;
drop policy if exists "watchlists_own" on public.watchlists;
create policy "watchlists_own" on public.watchlists
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.forecasts enable row level security;
drop policy if exists "forecasts_own" on public.forecasts;
create policy "forecasts_own" on public.forecasts
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.chat_sessions enable row level security;
drop policy if exists "chat_sessions_own" on public.chat_sessions;
create policy "chat_sessions_own" on public.chat_sessions
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.alerts enable row level security;
drop policy if exists "alerts_own" on public.alerts;
create policy "alerts_own" on public.alerts
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.portfolios enable row level security;
drop policy if exists "portfolios_own" on public.portfolios;
create policy "portfolios_own" on public.portfolios
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Server-only tables: RLS enabled with no public/authenticated policies (service_role only).
alter table public.admin_settings enable row level security;
alter table public.flagged_conversations enable row level security;

-- Announcements: publicly readable only when active and unexpired; writes are service_role only.
alter table public.announcements enable row level security;
drop policy if exists "announcements_read_active" on public.announcements;
create policy "announcements_read_active" on public.announcements
  for select using (active = true and (expires_at is null or expires_at > now()));

-- Atomic daily forecast usage increment to prevent quota race conditions.
create or replace function public.increment_forecast_usage(p_user_id uuid, p_today date, p_limit int)
returns table(allowed boolean, new_count int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
  v_reset date;
begin
  select forecasts_today, forecasts_today_reset
    into v_count, v_reset
    from public.profiles
   where id = p_user_id
   for update;

  if not found then
    return query select true, 0;
    return;
  end if;

  if v_reset is null or v_reset <> p_today then
    v_count := 1;
    update public.profiles
       set forecasts_today = v_count,
           forecasts_today_reset = p_today,
           last_active = now()
     where id = p_user_id;
    return query select true, v_count;
    return;
  end if;

  if v_count >= p_limit then
    return query select false, v_count;
    return;
  end if;

  v_count := v_count + 1;
  update public.profiles
     set forecasts_today = v_count,
         last_active = now()
   where id = p_user_id;
  return query select true, v_count;
end;
$$;

-- Restrict atomic quota RPC to service_role only.
revoke all on function public.increment_forecast_usage(uuid, date, int) from public, anon, authenticated;
grant execute on function public.increment_forecast_usage(uuid, date, int) to service_role;

-- Service role bypasses RLS; anon/authenticated clients use policies above.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
