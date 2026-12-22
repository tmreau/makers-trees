-- Makers Trees — schéma Supabase
-- À exécuter une fois dans Supabase > SQL Editor.
-- Les tables ne sont PAS accessibles directement par le navigateur (RLS sans policy + revoke).
-- Tout passe par 3 fonctions : submit_guesses, get_leaderboard, get_answers.

create table if not exists public.answers (
  tree_id text primary key,
  maker   text not null
);

create table if not exists public.submissions (
  id         bigserial primary key,
  player     text not null,
  player_key text not null unique,          -- e-mail normalisé : 1 essai par personne
  email      text,
  guesses    jsonb not null,
  score      int  not null,
  total      int  not null,
  created_at timestamptz not null default now()
);

alter table public.answers     enable row level security;
alter table public.submissions enable row level security;
revoke all on public.answers, public.submissions from anon, authenticated;
-- Admin (clé secrète) : gestion des réponses et modération
grant select, insert, update, delete on public.answers, public.submissions to service_role;
grant usage, select on sequence public.submissions_id_seq to service_role;

-- Heure de révélation des réponses / fin du jeu (modifiable via la table settings)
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


-- Ouverture du jeu (avant : soumissions refusées)
create or replace function public.open_at() returns timestamptz
language sql immutable as $$
  select timestamptz '2026-12-22 14:00:00 Europe/Paris'
$$;

-- Soumission : e-mail @make.org obligatoire (1 essai par e-mail), score calculé côté serveur
create or replace function public.submit_guesses(p_email text, p_guesses jsonb)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name  text;
  v_score int;
  v_total int;
begin
  if now() < open_at() then
    raise exception 'NOT_OPEN';
  end if;
  if now() >= reveal_at() then
    raise exception 'GAME_CLOSED';
  end if;
  if v_email !~ '^[a-z0-9][a-z0-9._%+-]*@make\.org$' or length(v_email) > 80 then
    raise exception 'INVALID_EMAIL';
  end if;
  if jsonb_typeof(p_guesses) <> 'object' then
    raise exception 'INVALID_GUESSES';
  end if;
  if exists (select 1 from submissions where player_key = v_email) then
    raise exception 'ALREADY_PLAYED';
  end if;

  -- "prenom.nom@make.org" -> "Prenom Nom" (l'e-mail n'est jamais exposé publiquement)
  v_name := initcap(trim(regexp_replace(split_part(v_email, '@', 1), '[._+%]+', ' ', 'g')));

  select count(*) filter (where p_guesses ->> a.tree_id = a.maker), count(*)
    into v_score, v_total
    from answers a;

  insert into submissions (player, player_key, email, guesses, score, total)
  values (v_name, v_email, v_email, p_guesses, v_score, v_total);

  -- Le score n'est PAS renvoyé : il reste secret jusqu'à 17h (sinon on pourrait deviner les réponses)
  return json_build_object('player', v_name);
exception
  when unique_violation then raise exception 'ALREADY_PLAYED';
end $$;

-- Leaderboard : avant 17h, uniquement les participants (sans score) ;
-- après 17h, classement complet : meilleur score, puis le plus rapide à avoir joué
create or replace function public.get_leaderboard()
returns table (player text, score int, total int, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.player,
         case when now() >= reveal_at() then s.score end,
         case when now() >= reveal_at() then s.total end,
         s.created_at
    from submissions s
   order by case when now() >= reveal_at() then s.score end desc nulls last, s.created_at asc
$$;

-- Réponses : uniquement à partir de 17h (heure de Paris), contrôlé côté serveur
create or replace function public.get_answers()
returns table (tree_id text, maker text)
language plpgsql stable security definer set search_path = public as $$
begin
  if now() < reveal_at() then
    raise exception 'NOT_YET';
  end if;
  return query select a.tree_id, a.maker from answers a order by a.tree_id;
end $$;

revoke all on function public.submit_guesses(text, jsonb), public.get_leaderboard(), public.get_answers() from public;
grant execute on function public.submit_guesses(text, jsonb) to anon;
grant execute on function public.get_leaderboard()           to anon;
grant execute on function public.get_answers()               to anon;

-- Horaires publics, lus par le site
create or replace function public.get_schedule() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('open_at', open_at(), 'reveal_at', reveal_at())
$$;
revoke all on function public.get_schedule() from public;
grant execute on function public.get_schedule() to anon;
