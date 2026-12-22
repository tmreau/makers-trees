-- Migration : heure de révélation modifiable (pour dévoiler les résultats avant 17h si tout le monde a joué)
create table if not exists public.settings (
  key   text primary key,
  value timestamptz not null
);
alter table public.settings enable row level security;
revoke all on public.settings from anon, authenticated;
grant select, insert, update, delete on public.settings to service_role;

insert into public.settings (key, value)
values ('reveal_at', timestamptz '2026-12-22 17:00:00 Europe/Paris')
on conflict (key) do nothing;

-- reveal_at() lit désormais la table (17h par défaut)
create or replace function public.reveal_at() returns timestamptz
language sql stable security definer set search_path = public as $$
  select coalesce((select value from settings where key = 'reveal_at'),
                  timestamptz '2026-12-22 17:00:00 Europe/Paris')
$$;

-- Horaires publics, lus par le site
create or replace function public.get_schedule() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('open_at', open_at(), 'reveal_at', reveal_at())
$$;
revoke all on function public.get_schedule() from public;
grant execute on function public.get_schedule() to anon;
