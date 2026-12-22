-- Migration : ouverture à 14h + scores cachés jusqu'à 17h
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

revoke all on function public.submit_guesses(text, jsonb), public.get_leaderboard() from public;
grant execute on function public.submit_guesses(text, jsonb) to anon;
grant execute on function public.get_leaderboard() to anon;
