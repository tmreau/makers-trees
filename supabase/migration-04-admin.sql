-- Migration : page /admin protégée par mot de passe (vérifié côté base, jamais dans le navigateur)
create table if not exists public.admin_secrets (
  id   int primary key default 1 check (id = 1),
  salt text not null,
  hash text not null
);
alter table public.admin_secrets enable row level security;
revoke all on public.admin_secrets from anon, authenticated;
grant select, insert, update, delete on public.admin_secrets to service_role;

create or replace function public.admin_check(p_password text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from admin_secrets
     where hash = encode(sha256(convert_to(salt || coalesce(p_password, ''), 'UTF8')), 'hex')
  )
$$;

-- Toutes les participations + bonnes réponses (organisateur uniquement)
create or replace function public.admin_results(p_password text) returns json
language plpgsql volatile security definer set search_path = public as $$
begin
  if not admin_check(p_password) then
    perform pg_sleep(1);                      -- freine les essais de mot de passe
    raise exception 'BAD_PASSWORD';
  end if;
  return json_build_object(
    'submissions', (select coalesce(json_agg(s order by s.score desc, s.created_at asc), '[]'::json)
                      from (select player, email, guesses, score, total, created_at from submissions) s),
    'answers',     (select coalesce(json_object_agg(tree_id, maker), '{}'::json) from answers),
    'open_at',     open_at(),
    'reveal_at',   reveal_at(),
    'now',         now()
  );
end $$;

-- Changer l'heure de révélation (ex. dévoiler maintenant)
create or replace function public.admin_set_reveal(p_password text, p_at timestamptz) returns timestamptz
language plpgsql volatile security definer set search_path = public as $$
begin
  if not admin_check(p_password) then
    perform pg_sleep(1);
    raise exception 'BAD_PASSWORD';
  end if;
  insert into settings (key, value) values ('reveal_at', p_at)
  on conflict (key) do update set value = excluded.value;
  return reveal_at();
end $$;

revoke all on function public.admin_check(text) from public, anon, authenticated;
revoke all on function public.admin_results(text), public.admin_set_reveal(text, timestamptz) from public;
grant execute on function public.admin_results(text) to anon;
grant execute on function public.admin_set_reveal(text, timestamptz) to anon;

-- Le mot de passe (empreinte salée) est ajouté séparément, hors du dépôt.
