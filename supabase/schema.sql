-- Kantinen-Swipe: anonyme Statistik in Supabase.
-- Einmal im Supabase-Dashboard unter „SQL Editor“ ausführen. Das Skript lässt sich gefahrlos erneut ausführen
-- (Funktionen werden ersetzt, Tabellen und Daten bleiben).
--
-- Sicherheitsmodell: Der öffentliche Schlüssel (publishable/anon) steht im Browser. Darum hat die Rolle anon
-- KEINEN direkten Zugriff auf die Tabellen (Row Level Security an, keine Policies, Rechte entzogen).
-- Schreiben und Lesen geht nur über die Funktionen unten. Sie prüfen jede Eingabe, und lesend geben sie
-- nur zusammengefasste Zahlen heraus. Es gibt keine Geräte-ID, keine IP und kein Konto in den Daten.

-- ---------- Tabellen ----------

create table if not exists public.game_rounds (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  score integer not null check (score between 1 and 100000),
  caught integer not null check (caught >= 1),
  max_combo integer not null check (max_combo >= 0),
  level integer not null check (level >= 1),
  duration_s integer not null check (duration_s between 1 and 7200),
  location text check (location is null or location ~ '^[a-z]{2,12}$')
);
-- Früher gab es einen freiwilligen Spitznamen. Alles bleibt jetzt vollständig anonym: Spalte samt Inhalt löschen.
alter table public.game_rounds drop column if exists nickname;
create index if not exists game_rounds_score_idx on public.game_rounds (score desc);
create index if not exists game_rounds_created_idx on public.game_rounds (created_at);

create table if not exists public.votes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  menu_date date not null,
  location text not null check (location ~ '^[a-z]{2,12}$'),
  restaurant text not null check (char_length(restaurant) between 1 and 80),
  dish text not null check (char_length(dish) between 1 and 200),
  category text not null check (category in ('Hauptgericht', 'Suppe', 'Salat', 'Beilage', 'Dessert', 'Snack', 'Getränk')),
  diet text check (diet in ('vegan', 'vegetarisch', 'fisch', 'fleisch')),
  kcal integer check (kcal between 0 and 5000),
  liked boolean not null
);
create index if not exists votes_created_idx on public.votes (created_at);
create index if not exists votes_menu_date_idx on public.votes (menu_date);

-- Verlauf der KI-Gegenprobe (Nährwerte KI gegenüber Baukasten), vom Build mit dem geheimen Schlüssel geschrieben.
-- Eine Zeile pro Tag: spätere Builds desselben Tages überschreiben sie (upsert über day).
create table if not exists public.nutrition_runs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  day date not null unique default ((now() at time zone 'Europe/Berlin')::date),
  dishes integer not null check (dishes >= 0),
  compared integer not null check (compared >= 0),
  median_kcal integer,
  median_protein integer,
  median_fat integer,
  replaced integer not null default 0 check (replaced >= 0),
  threshold numeric
);

alter table public.game_rounds enable row level security;
alter table public.votes enable row level security;
alter table public.nutrition_runs enable row level security;
-- Keine Policies: anon und authenticated sehen und ändern nichts direkt.
revoke all on table public.game_rounds, public.votes, public.nutrition_runs from anon, authenticated;
-- Der Build schreibt mit dem geheimen Schlüssel (Rolle service_role, umgeht RLS) nur in nutrition_runs.
grant select, insert, update on table public.nutrition_runs to service_role;

-- ---------- Aufräumen ----------
-- Damit die Datenbank nicht wächst: Bewertungen und Spiele bleiben 31 Tage (das Dashboard zeigt höchstens 30),
-- nur die zehn besten Runden aller Zeiten bleiben als Rekorde. Der KI-Verlauf bleibt 90 Tage.
-- Läuft von selbst (bei etwa jedem 50. Schreiben, siehe unten) und einmal am Ende dieses Skripts. Nicht öffentlich aufrufbar.
create or replace function public.stats_prune() returns void
language sql security definer set search_path = '' as $$
  delete from public.votes where created_at < now() - interval '31 days';
  delete from public.game_rounds where created_at < now() - interval '31 days'
    and id not in (select id from public.game_rounds order by score desc, created_at limit 10);
  delete from public.nutrition_runs where day < (now() at time zone 'Europe/Berlin')::date - 90;
$$;

-- ---------- Schreiben (öffentlich) ----------

-- Ein Spiel speichern. Prüft, ob die Zahlen zum Spiel passen (Stufe = Punkte / 8 + 1, höchstens 13 Punkte je Fang,
-- höchstens 4 Fänge pro Sekunde). Fälschen lässt sich das nicht ganz verhindern, aber unsinnige Werte fliegen raus.
-- p_nickname gibt es nur noch, damit ältere Seiten nicht scheitern: er wird nie gespeichert.
-- Gibt den Platz in der Wochen- und der Gesamtwertung zurück.
create or replace function public.submit_round(
  p_score integer, p_caught integer, p_max_combo integer, p_level integer, p_duration_s integer,
  p_nickname text default null, p_location text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  week_start timestamptz := date_trunc('week', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin';
begin
  if p_score is null or p_caught is null or p_max_combo is null or p_level is null or p_duration_s is null
     or p_score < 1 or p_score > 100000 or p_caught < 1 or p_caught > p_score or p_score > p_caught * 13
     or p_max_combo < 0 or p_max_combo > p_caught or p_level <> p_score / 8 + 1
     or p_duration_s < 1 or p_duration_s > 7200 or p_caught > p_duration_s * 4 then
    raise exception 'unplausible Runde' using errcode = '22023';
  end if;
  if p_location is not null and p_location !~ '^[a-z]{2,12}$' then
    raise exception 'ungültiger Standort' using errcode = '22023';
  end if;
  if (select count(*) from public.game_rounds where created_at > now() - interval '1 minute') >= 60 then
    raise exception 'zu viele Runden, bitte später' using errcode = '54000';
  end if;
  insert into public.game_rounds (score, caught, max_combo, level, duration_s, location)
  values (p_score, p_caught, p_max_combo, p_level, p_duration_s, p_location);
  if random() < 0.02 then perform public.stats_prune(); end if;
  return jsonb_build_object(
    'week', (select count(*) + 1 from public.game_rounds where created_at >= week_start and score > p_score),
    'all', (select count(*) + 1 from public.game_rounds where score > p_score)
  );
end $$;

-- Eine Bewertung (Like/Nope) speichern. Gibt die ID zurück, damit „Rückgängig“ sie wieder löschen kann.
create or replace function public.submit_vote(
  p_menu_date date, p_location text, p_restaurant text, p_dish text, p_category text,
  p_diet text, p_kcal integer, p_liked boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
  today date := (now() at time zone 'Europe/Berlin')::date;
begin
  if p_menu_date is null or p_menu_date < today - 14 or p_menu_date > today + 14 then
    raise exception 'ungültiges Datum' using errcode = '22023';
  end if;
  if (select count(*) from public.votes where created_at > now() - interval '1 minute') >= 600 then
    raise exception 'zu viele Bewertungen, bitte später' using errcode = '54000';
  end if;
  insert into public.votes (menu_date, location, restaurant, dish, category, diet, kcal, liked)
  values (p_menu_date, p_location, btrim(p_restaurant), btrim(p_dish), p_category, p_diet, p_kcal, p_liked)
  returning id into new_id;
  if random() < 0.02 then perform public.stats_prune(); end if;
  return new_id;
end $$;

-- „Rückgängig“: löscht eine eigene Bewertung. Die ID ist zufällig, nur wer sie gespeichert hat, kennt sie.
create or replace function public.undo_vote(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.votes where id = p_id and created_at > now() - interval '14 days';
  return found;
end $$;

-- ---------- Lesen (öffentlich, nur Summen) ----------

-- Bestenliste seit p_since (null = Rekorde aller Zeiten): die zehn besten Runden, ohne Namen. Nur intern (über public_stats).
create or replace function public.stats_leaderboard(p_since timestamptz, p_location text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('score', score, 'level', level, 'created_at', created_at) order by score desc, created_at), '[]')
  from (
    select score, level, created_at from public.game_rounds
    where (p_since is null or created_at >= p_since) and (p_location is null or location = p_location)
    order by score desc, created_at limit 10
  ) y
$$;

-- Alles für die Statistikseite in einer Abfrage. p_location: 'ffm', 'dus', 'han' oder null (alle).
create or replace function public.public_stats(p_location text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  with
  t as (
    select now() at time zone 'Europe/Berlin' as local_now,
           date_trunc('week', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin' as week_start,
           date_trunc('day', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin' as day_start,
           date_trunc('month', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin' as month_start,
           date_trunc('week', now() at time zone 'Europe/Berlin')::date as monday
  ),
  v as (select * from public.votes where p_location is null or location = p_location),
  v30 as (select * from v where created_at > now() - interval '30 days'),
  g as (select * from public.game_rounds where p_location is null or location = p_location),
  g30 as (select * from g where created_at > now() - interval '30 days'),
  -- Bewertungen und Spiele der letzten 30 Tage zusammen, für Heatmap und Wochentage
  act as (select created_at from v30 union all select created_at from g30)
  select jsonb_build_object(
    'generatedAt', now(),
    -- Summen über die letzten 30 Tage (älteres wird ohnehin gelöscht); Rekord und Ø über alle gespeicherten Runden
    'totals', jsonb_build_object(
      'votes', (select count(*) from v30),
      'likes', (select count(*) from v30 where liked),
      'rounds', (select count(*) from g30),
      'days', (select count(distinct (created_at at time zone 'Europe/Berlin')::date) from v30),
      'today', (select count(*) from v, t where created_at >= t.day_start),
      'roundsToday', (select count(*) from g, t where created_at >= t.day_start),
      'best', (select max(score) from g),
      'avgScore', (select round(avg(score)) from g)
    ),
    -- Verlauf der letzten 30 Tage (Berliner Datum), auch Tage ohne Daten
    'daily', (select jsonb_agg(jsonb_build_object(
        'day', d::date,
        'likes', (select count(*) from v30 where liked and (created_at at time zone 'Europe/Berlin')::date = d::date),
        'nopes', (select count(*) from v30 where not liked and (created_at at time zone 'Europe/Berlin')::date = d::date),
        'rounds', (select count(*) from g30 where (created_at at time zone 'Europe/Berlin')::date = d::date)
      ) order by d)
      from t, generate_series(t.local_now::date - 29, t.local_now::date, interval '1 day') d),
    -- Wochentag (1 = Montag) mal Stunde
    'heatmap', coalesce((select jsonb_agg(x) from (
      select extract(isodow from created_at at time zone 'Europe/Berlin')::int as day,
             extract(hour from created_at at time zone 'Europe/Berlin')::int as hour, count(*) as n
      from act group by 1, 2) x), '[]'),
    -- Punkteverteilung (Zehnerschritte), alle Runden
    'scores', coalesce((select jsonb_agg(x order by x.bucket) from (
      select least(score / 10 * 10, 150) as bucket, count(*) as n from g group by 1) x), '[]'),
    -- Kalorien der bewerteten Gerichte in 200er-Schritten, Likes und Nopes getrennt
    'kcalBins', coalesce((select jsonb_agg(x order by x.bin) from (
      select least(kcal / 200 * 200, 1600) as bin, count(*) filter (where liked) as likes, count(*) filter (where not liked) as nopes
      from v30 where kcal is not null group by 1) x), '[]'),
    'restaurants', coalesce((select jsonb_agg(x) from (
      select restaurant, location, count(*) filter (where liked) as likes, count(*) as total
      from v30 group by restaurant, location order by total desc limit 12) x), '[]'),
    'leaderboard', jsonb_build_object(
      'week', public.stats_leaderboard((select week_start from t), p_location),
      'month', public.stats_leaderboard((select month_start from t), p_location),
      'all', public.stats_leaderboard(null, p_location)
    ),
    -- Gerichte dieser Woche (Speiseplan-Datum), nach Likes
    'topDishes', coalesce((select jsonb_agg(x) from (
      select dish, restaurant, location, count(*) filter (where liked) as likes, count(*) filter (where not liked) as nopes
      from v, t where menu_date >= t.monday and menu_date < t.monday + 7
      group by dish, restaurant, location having count(*) filter (where liked) > 0
      order by likes desc, nopes, dish limit 10) x), '[]'),
    'flopDishes', coalesce((select jsonb_agg(x) from (
      select dish, restaurant, location, count(*) filter (where liked) as likes, count(*) filter (where not liked) as nopes
      from v, t where menu_date >= t.monday and menu_date < t.monday + 7
      group by dish, restaurant, location having count(*) filter (where not liked) > 0
      order by nopes desc, likes, dish limit 5) x), '[]'),
    'categories', coalesce((select jsonb_agg(x) from (
      select category, count(*) filter (where liked) as likes, count(*) as total
      from v30 group by category order by total desc) x), '[]'),
    'diets', coalesce((select jsonb_agg(x) from (
      select diet, count(*) filter (where liked) as likes, count(*) as total
      from v30 where diet is not null group by diet order by total desc) x), '[]'),
    'kcal', jsonb_build_object(
      'liked', (select round(avg(kcal)) from v30 where liked and kcal is not null),
      'noped', (select round(avg(kcal)) from v30 where not liked and kcal is not null)
    ),
    -- Nutzung der letzten 30 Tage (Bewertungen und Spiele), Berliner Zeit. Wochentag 1 = Montag.
    'weekdays', coalesce((select jsonb_agg(x order by x.day) from (
      select extract(isodow from created_at at time zone 'Europe/Berlin')::int as day, count(*) as n
      from act group by 1) x), '[]'),
    'hours', coalesce((select jsonb_agg(x order by x.hour) from (
      select extract(hour from created_at at time zone 'Europe/Berlin')::int as hour, count(*) as n
      from act group by 1) x), '[]'),
    'nutrition', coalesce((select jsonb_agg(x order by x.day) from (
      select day, dishes, compared, median_kcal, median_protein, median_fat, replaced, threshold
      from public.nutrition_runs order by day desc limit 30) x), '[]')
  )
$$;

-- ---------- Rechte ----------
revoke execute on function public.submit_round(integer, integer, integer, integer, integer, text, text) from public, anon, authenticated;
revoke execute on function public.submit_vote(date, text, text, text, text, text, integer, boolean) from public, anon, authenticated;
revoke execute on function public.undo_vote(uuid) from public, anon, authenticated;
revoke execute on function public.public_stats(text) from public, anon, authenticated;
revoke execute on function public.stats_leaderboard(timestamptz, text) from public, anon, authenticated;
revoke execute on function public.stats_prune() from public, anon, authenticated;
grant execute on function public.submit_round(integer, integer, integer, integer, integer, text, text) to anon, authenticated;
grant execute on function public.submit_vote(date, text, text, text, text, text, integer, boolean) to anon, authenticated;
grant execute on function public.undo_vote(uuid) to anon, authenticated;
grant execute on function public.public_stats(text) to anon, authenticated;

-- Einmal aufräumen (alte Daten aus der Zeit vor der Aufbewahrungsfrist)
select public.stats_prune();
