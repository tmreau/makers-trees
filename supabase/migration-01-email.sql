-- Migration : passage à l'e-mail @make.org
alter table public.submissions add column if not exists email text;
drop function if exists public.submit_guesses(text, jsonb);

-- Soumission : e-mail @make.org obligatoire (1 essai par e-mail), score calculé côté serveur
create or replace function public.submit_guesses(p_email text, p_guesses jsonb)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name  text;
  v_score int;
  v_total int;
  v_rank  int;
begin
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

  select count(*) + 1 into v_rank
    from submissions s
   where s.score > v_score
      or (s.score = v_score and s.player_key <> v_email);  -- à égalité, les premiers passent devant

  return json_build_object('player', v_name, 'score', v_score, 'total', v_total, 'rank', v_rank);
exception
  when unique_violation then raise exception 'ALREADY_PLAYED';
end $$;

revoke all on function public.submit_guesses(text, jsonb) from public;
grant execute on function public.submit_guesses(text, jsonb) to anon;
