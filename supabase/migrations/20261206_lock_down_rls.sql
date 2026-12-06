-- Apply once in the Supabase SQL editor on databases created from an older schema.sql.
-- Idempotent: safe to run more than once.

-- Users could previously update their own profile row directly (including tier and quota).
drop policy if exists "profiles_update_own" on public.profiles;

-- Replace read/write "for all" policies with read-only ones; the backend writes via service role.
drop policy if exists "watchlists_own" on public.watchlists;
drop policy if exists "watchlists_select_own" on public.watchlists;
create policy "watchlists_select_own" on public.watchlists for select using (auth.uid() = user_id);

drop policy if exists "forecasts_own" on public.forecasts;
drop policy if exists "forecasts_select_own" on public.forecasts;
create policy "forecasts_select_own" on public.forecasts for select using (auth.uid() = user_id);

drop policy if exists "chat_sessions_own" on public.chat_sessions;
drop policy if exists "chat_sessions_select_own" on public.chat_sessions;
create policy "chat_sessions_select_own" on public.chat_sessions for select using (auth.uid() = user_id);

-- These tables had RLS disabled, so anyone with the public anon key could read and write them.
alter table public.alerts enable row level security;
alter table public.portfolios enable row level security;
alter table public.admin_settings enable row level security;
alter table public.flagged_conversations enable row level security;
alter table public.announcements enable row level security;

-- List elevated accounts; confirm each pro/admin tier was granted intentionally (self-promotion was possible).
select id, email, tier from public.profiles where tier in ('pro', 'admin') order by tier;
