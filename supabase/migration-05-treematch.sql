-- Migration : TreeMatch (duels « sapin de Pierre » contre chaque sapin du jeu)
create table if not exists public.treematch_votes (
  id         bigserial primary key,
  email      text not null,
  tree_id    text not null,
  winner     text not null check (winner in ('challenger', 'tree')),
  created_at timestamptz not null default now(),
  unique (email, tree_id)                   -- un vote par personne et par duel
);
alter table public.treematch_votes enable row level security;
revoke all on public.treematch_votes from anon, authenticated;
grant select, insert, update, delete on public.treematch_votes to service_role;
grant usage, select on sequence public.treematch_votes_id_seq to service_role;

-- Enregistre un vote (ignoré si déjà voté pour ce duel)
create or replace function public.treematch_vote(p_email text, p_tree_id text, p_winner text) returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_n int;
begin
  if v_email !~ '^[a-z0-9][a-z0-9._%+-]*@make\.org$' or length(v_email) > 80 then
    raise exception 'INVALID_EMAIL';
  end if;
  if p_winner not in ('challenger', 'tree') then
    raise exception 'INVALID_VOTE';
  end if;
  if not exists (select 1 from answers where tree_id = p_tree_id) then
    raise exception 'INVALID_VOTE';
  end if;
  insert into treematch_votes (email, tree_id, winner) values (v_email, p_tree_id, p_winner)
  on conflict (email, tree_id) do nothing;
  get diagnostics v_n = row_count;
  return json_build_object('recorded', v_n = 1);
end $$;

-- Duels déjà votés par une adresse (pour reprendre là où on s'était arrêté)
create or replace function public.treematch_my_votes(p_email text) returns table (tree_id text, winner text)
language sql stable security definer set search_path = public as $$
  select tree_id, winner from treematch_votes where email = lower(trim(coalesce(p_email, '')))
$$;

-- Résultats agrégés (aucune adresse exposée)
create or replace function public.treematch_results() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'voters', (select count(distinct email) from treematch_votes),
    'duels',  coalesce((select json_agg(d) from (
                 select tree_id,
                        count(*) filter (where winner = 'challenger') as challenger,
                        count(*) filter (where winner = 'tree')       as tree
                   from treematch_votes group by tree_id) d), '[]'::json)
  )
$$;

revoke all on function public.treematch_vote(text, text, text), public.treematch_my_votes(text), public.treematch_results() from public;
grant execute on function public.treematch_vote(text, text, text) to anon;
grant execute on function public.treematch_my_votes(text) to anon;
grant execute on function public.treematch_results() to anon;

-- Détail des votes par personne (organisateur uniquement, même mot de passe que /admin)
create or replace function public.admin_treematch(p_password text) returns json
language plpgsql volatile security definer set search_path = public as $$
begin
  if not admin_check(p_password) then
    perform pg_sleep(1);
    raise exception 'BAD_PASSWORD';
  end if;
  return json_build_object(
    'voters', coalesce((select json_agg(v order by v.last_vote desc) from (
                 select email,
                        json_object_agg(tree_id, winner) as votes,
                        count(*) as n,
                        count(*) filter (where winner = 'challenger') as challenger,
                        max(created_at) as last_vote
                   from treematch_votes group by email) v), '[]'::json),
    'duels',  coalesce((select json_agg(d) from (
                 select tree_id,
                        count(*) filter (where winner = 'challenger') as challenger,
                        count(*) filter (where winner = 'tree')       as tree
                   from treematch_votes group by tree_id) d), '[]'::json)
  );
end $$;
revoke all on function public.admin_treematch(text) from public;
grant execute on function public.admin_treematch(text) to anon;
